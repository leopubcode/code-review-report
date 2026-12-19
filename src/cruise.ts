import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DependencyGraph } from "./types.js";

export interface CruiseOptions {
  // Source directories relative to the project; "." for the whole project.
  sources: string[];
  // dependency-cruiser config file.
  config: string;
  // tsconfig relative to the project, used if it exists.
  tsConfig?: string;
}

interface CruiseResult {
  modules: {
    source: string;
    dependencies: { resolved: string; coreModule: boolean; couldNotResolve: boolean; dependencyTypes: string[] }[];
  }[];
}

// The dependency graph of the project's sources. Source directories that
// don't exist (e.g. at a revision before they were added) are skipped.
export function cruise(projectDir: string, options: CruiseOptions): DependencyGraph {
  const sources = options.sources.filter((source) => existsSync(path.join(projectDir, source)));
  const graph: DependencyGraph = new Map();
  if (sources.length === 0) return graph;

  const inSources = sourceFilter(options.sources);
  const args = [packageBin("dependency-cruiser", "depcruise"), ...sources, "--config", options.config, "--output-type", "json"];
  if (!options.sources.includes(".")) args.push("--include-only", `^(?:${options.sources.map(escapeRegExp).join("|")})/`);
  if (options.tsConfig && existsSync(path.join(projectDir, options.tsConfig))) args.push("--ts-config", options.tsConfig);
  const json = execFileSync(process.execPath, args, { cwd: projectDir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

  for (const mod of (JSON.parse(json) as CruiseResult).modules) {
    if (!inSources(mod.source)) continue;
    graph.set(
      mod.source,
      new Map(
        mod.dependencies
          .filter((d) => !d.coreModule && !d.couldNotResolve && inSources(d.resolved))
          .map((d) => [d.resolved, d.dependencyTypes.includes("type-only")]),
      ),
    );
  }
  return graph;
}

function sourceFilter(sources: string[]): (file: string) => boolean {
  return (file) =>
    sources.some((source) =>
      source === "." ? !file.split("/").includes("node_modules") && !path.isAbsolute(file) : file.startsWith(`${source}/`),
    );
}

// The path of a bin script of one of this package's dependencies, to run with
// node, so the dependency's own version is used rather than whatever is on PATH.
export function packageBin(name: string, bin: string): string {
  let dir = path.dirname(fileURLToPath(import.meta.resolve(name)));
  for (;;) {
    const manifest = path.join(dir, "package.json");
    if (existsSync(manifest)) {
      const pkg = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string; bin?: Record<string, string> };
      if (pkg.name === name && pkg.bin?.[bin]) return path.join(dir, pkg.bin[bin]);
    }
    if (path.dirname(dir) === dir) throw new Error(`can't find the ${bin} script of ${name}`);
    dir = path.dirname(dir);
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
