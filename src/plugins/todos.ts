import type { Plugin } from "../types.js";

export interface TodosOptions {
  // The labels to look for, e.g. ["TODO", "FIXME", "HACK"]. They replace the
  // default, so include "TODO" to keep it. A label matches as a whole word,
  // case-sensitively, so "TODO" doesn't match "TODOS" or "todo". Default: ["TODO"].
  labels?: string[];
  // Globs of the files to scan. Default: every changed file.
  include?: string[];
}

// Lists the TODO comments (or any other labels) added or removed by the
// change, with their labels and line numbers.
export function todos(options: TodosOptions = {}): Plugin {
  const labels = options.labels ?? ["TODO"];
  if (labels.length === 0 || labels.some((label) => label === "")) throw new Error("todos: labels must be non-empty strings");
  const escaped = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(?<![\\w])(${escaped.join("|")})(?![\\w])`);
  return {
    id: "todos",
    label: labels.length === 1 ? labels[0] : "TODOs",
    include: options.include,
    analyze(file) {
      const rows: string[][] = [];
      for (const hunk of file.hunks) {
        for (const [side, mark] of [["added", "+"], ["removed", "−"]] as const) {
          for (const line of hunk[side]) {
            const match = pattern.exec(line.text);
            if (match) rows.push([mark, String(line.number), match[1], line.text.trim()]);
          }
        }
      }
      if (rows.length === 0) return undefined;
      const added = rows.filter((row) => row[0] === "+").length;
      const summary = [added && `${added} added`, rows.length - added && `${rows.length - added} removed`].filter(Boolean).join(", ");
      return {
        summary,
        badge: added ? { text: "new", tone: "warn" } : undefined,
        details: [{ type: "table", columns: ["", "Line", "Label", "Code"], rows }],
      };
    },
  };
}
