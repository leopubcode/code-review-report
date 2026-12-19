import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { outlineFiles, summarizeChange } from "./change-summary.js";
import { cruise, type CruiseOptions } from "./cruise.js";
import { toDot } from "./dot.js";
import { changedFiles, mergeBase, openRepo, withRevision } from "./git.js";
import { diffGraphs } from "./graph-diff.js";
import { runPlugins } from "./plugin.js";
import { renderHtml, renderSvg } from "./render.js";
import type { Edge, FileStatus, ModuleStatus, Plugin, Section, Summary } from "./types.js";

export { formatSummary } from "./change-summary.js";
export { toDot } from "./dot.js";
export { addSummaryPanel } from "./panel.js";
export { globToRegExp, lineMatcher, runPlugins } from "./plugin.js";
export { analyticsEvents, type AnalyticsCall, type AnalyticsEventsOptions } from "./plugins/analytics-events.js";
export { envVariables, type EnvVariablesOptions } from "./plugins/env-variables.js";
export { logCalls, type LogCallsOptions } from "./plugins/log-calls.js";
export { packageChanges, type PackageChangesOptions } from "./plugins/package-changes.js";
export { reactComponents } from "./plugins/react-components.js";
export { reactForms, type ReactFormsOptions } from "./plugins/react-forms.js";
export { sqlSchemaChanges } from "./plugins/sql-schema.js";
export { todos, type TodosOptions } from "./plugins/todos.js";
export { renderHtml, renderSvg } from "./render.js";
export type * from "./types.js";

export interface ReportOptions {
  // The project directory, inside a git repository. Default: the current directory.
  cwd?: string;
  // The branch or commit to compare against; the comparison is with where
  // HEAD branched from it. Default: "main".
  base?: string;
  // Source directories relative to the project; "." for the whole project.
  // Default: ["src"].
  sources?: string[];
  // tsconfig relative to the project. Default: "tsconfig.json", if it exists.
  tsConfig?: string;
  // dependency-cruiser config file. Default: the project's
  // .dependency-cruiser.{js,cjs,mjs,json}, else a built-in one.
  config?: string;
  // Plugins that analyze the changed files into report sections. Each scans
  // the files matching its `include` patterns, or every changed file in the
  // repository if it has none.
  plugins?: Plugin[];
}

export type Format = "html" | "svg" | "dot";

// Every module in the head or base graph: its status, and its summary, which
// lists the changed declarations of changed modules and, for affected and
// modified modules, the import chains to (other) changed modules.
export interface Report {
  base: string;
  mergeBase: string;
  status: Map<string, ModuleStatus>;
  edges: Edge[];
  summaries: Map<string, Summary>;
  // One per plugin, in order.
  sections: Section[];
}

const CONFIG_FILES = [".dependency-cruiser.js", ".dependency-cruiser.cjs", ".dependency-cruiser.mjs", ".dependency-cruiser.json"];
const DEFAULT_CONFIG = fileURLToPath(new URL("../default-config.cjs", import.meta.url));

export function buildReport(options: ReportOptions = {}): Report {
  const projectDir = path.resolve(options.cwd ?? ".");
  const base = options.base ?? "main";
  const sources = (options.sources ?? ["src"]).map((source) => path.posix.normalize(source).replace(/\/$/, ""));
  if (options.tsConfig && !existsSync(path.resolve(projectDir, options.tsConfig))) {
    throw new Error(`can't find ${options.tsConfig}`);
  }
  const tsConfig = options.tsConfig ?? (existsSync(path.join(projectDir, "tsconfig.json")) ? "tsconfig.json" : undefined);
  const cruiseOptions: CruiseOptions = {
    sources,
    tsConfig,
    config: options.config
      ? path.resolve(options.config)
      : (CONFIG_FILES.map((file) => path.join(projectDir, file)).find(existsSync) ?? DEFAULT_CONFIG),
  };

  const repo = openRepo(projectDir);
  const revision = mergeBase(repo, base);
  const changes = changedFiles(repo, revision, sources);
  const filesWith = (...statuses: FileStatus[]) => [...changes].filter(([, s]) => statuses.includes(s)).map(([file]) => file);

  const headGraph = cruise(projectDir, cruiseOptions);
  const headOutlines = outlineFiles(projectDir, filesWith("added", "modified"), tsConfig);
  const basePaths = [...sources, ...(tsConfig ? tsConfigChain(projectDir, tsConfig) : []), "package.json"];
  const { baseGraph, baseOutlines } = withRevision(repo, revision, basePaths, (dir) => ({
    baseGraph: cruise(dir, cruiseOptions),
    baseOutlines: outlineFiles(dir, filesWith("modified", "removed"), tsConfig),
  }));

  const { status, edges, causes } = diffGraphs(baseGraph, headGraph, changes);
  const summaries = new Map<string, Summary>();
  for (const [mod, s] of status) {
    const change = changes.get(mod);
    const summary = change
      ? summarizeChange(mod, change, baseOutlines.get(mod), headOutlines.get(mod))
      : { file: mod, status: s, notes: [], changes: [] };
    const modCauses = causes.get(mod);
    summaries.set(mod, modCauses?.length ? { ...summary, causes: modCauses } : summary);
  }
  return { base, mergeBase: revision, status, edges, summaries, sections: runPlugins(repo, revision, options.plugins ?? []) };
}

export function generateReport(options: ReportOptions & { format?: Format } = {}): string {
  const dot = toDot(buildReport(options));
  if (options.format === "dot") return dot;
  const svg = renderSvg(dot);
  return options.format === "svg" ? svg : renderHtml(svg);
}

// The tsconfig and the files it extends by relative path (relative to the
// project), so they can be extracted at the base revision.
function tsConfigChain(projectDir: string, tsConfig: string): string[] {
  const files: string[] = [];
  const queue = [path.resolve(projectDir, tsConfig)];
  while (queue.length > 0) {
    const file = queue.pop()!;
    const relative = path.relative(projectDir, file).split(path.sep).join("/");
    if (files.includes(relative)) continue;
    files.push(relative);
    const extendsField: unknown = ts.readConfigFile(file, ts.sys.readFile).config?.extends;
    for (const parent of [extendsField].flat()) {
      if (typeof parent !== "string" || !parent.startsWith(".")) continue;
      const resolved = path.resolve(path.dirname(file), parent);
      queue.push(existsSync(resolved) || resolved.endsWith(".json") ? resolved : `${resolved}.json`);
    }
  }
  return files;
}
