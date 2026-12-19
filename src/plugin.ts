import { readFileSync } from "node:fs";
import path from "node:path";
import { changedFiles, fileChange, projectFiles, type Repo } from "./git.js";
import type { FileChange, Finding, Plugin, PluginContext, Section, SectionFile } from "./types.js";

// Converts a glob (`*` within a directory, `**` across directories, `?`; a
// trailing "/" means everything under the directory) to a regular expression.
export function globToRegExp(glob: string): RegExp {
  const pattern = glob.endsWith("/") ? `${glob}**` : glob;
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*" && pattern[i + 1] === "*") {
      const slash = pattern[i + 2] === "/";
      source += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else source += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}

// Runs the plugins on the changed files of the project, each on the files it
// includes (all of them by default). A plugin that throws gets an error in its
// section instead of failing the report.
export function runPlugins(repo: Repo, revision: string, plugins: Plugin[]): Section[] {
  if (plugins.length === 0) return [];
  const changes = changedFiles(repo, revision, ["."]);
  const cache = new Map<string, FileChange>();
  const load = (file: string) => {
    if (!cache.has(file)) cache.set(file, fileChange(repo, revision, file, changes.get(file)!));
    return cache.get(file)!;
  };
  let files: string[] | undefined;
  const texts = new Map<string, string | undefined>();
  const context: PluginContext = {
    files: () => (files ??= projectFiles(repo)),
    read(file) {
      if (!texts.has(file)) {
        try {
          const text = readFileSync(path.join(repo.projectDir, file), "utf8");
          texts.set(file, text.includes("\0") ? undefined : text);
        } catch {
          texts.set(file, undefined);
        }
      }
      return texts.get(file);
    },
  };
  return plugins.map((plugin) => {
    const section: Section = { id: plugin.id, label: plugin.label, files: [] };
    const patterns = plugin.include?.map(globToRegExp);
    const files = [...changes.keys()].filter((file) => !patterns || patterns.some((p) => p.test(file))).sort();
    try {
      for (const file of files) {
        const change = load(file);
        const finding: Finding | undefined = plugin.analyze(change, context);
        if (finding) section.files.push({ file, status: change.status, finding } satisfies SectionFile);
      }
    } catch (error) {
      section.error = error instanceof Error ? error.message : String(error);
    }
    return section;
  });
}

// A plugin that reports the files with added or removed lines matching a
// pattern, listing them; e.g. console.log calls or tracing statements.
export function lineMatcher(options: {
  id: string;
  label: string;
  pattern: RegExp;
  include?: string[];
  // Which lines to look at. Default: added and removed.
  sides?: ("added" | "removed")[];
}): Plugin {
  const sides = options.sides ?? ["added", "removed"];
  const pattern = new RegExp(options.pattern.source, options.pattern.flags.replace(/[gy]/g, ""));
  return {
    id: options.id,
    label: options.label,
    include: options.include,
    analyze(file) {
      const rows: string[][] = [];
      for (const hunk of file.hunks) {
        for (const side of sides) {
          for (const line of hunk[side]) {
            if (pattern.test(line.text)) rows.push([side === "added" ? "+" : "−", String(line.number), line.text.trim()]);
          }
        }
      }
      if (rows.length === 0) return undefined;
      const added = rows.filter((r) => r[0] === "+").length;
      const parts = [added && `${added} added`, rows.length - added && `${rows.length - added} removed`].filter(Boolean);
      return { summary: parts.join(", "), details: [{ type: "table", columns: ["", "Line", "Code"], rows }] };
    },
  };
}
