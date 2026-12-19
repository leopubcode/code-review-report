import type { Plugin } from "../types.js";

export interface LogCallsOptions {
  // The functions to look for, as the text of the callee: "console.log",
  // "logger.error", "debug". `*` stands for any name or dotted path, so
  // "*.log" matches logger.log and this.app.logger.log, and "console.*"
  // matches every method of console. Default: ["console.log"].
  loggers?: string[];
  // Globs of the files to scan. Default: every changed file.
  include?: string[];
  // The section's title and id, to tell several instances apart. Default:
  // "console.log" for the default loggers, else "Log calls".
  label?: string;
  id?: string;
}

// Calls like `a.b?.c(`: the callee is everything from the start of the name
// to the parenthesis. A name after `.` or `)` belongs to a longer expression
// and is skipped.
const CALL = /(?<![\w$.])[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*(?=\s*\()/g;

// Lists the log calls added or removed by the change, with their line
// numbers. A line is looked at as text, so calls in comments and strings
// match too.
export function logCalls(options: LogCallsOptions = {}): Plugin {
  const loggers = options.loggers ?? ["console.log"];
  if (loggers.length === 0 || loggers.some((logger) => logger.trim() === "")) throw new Error("logCalls: loggers must be non-empty strings");
  const patterns = loggers.map((logger) => {
    const source = logger.trim().split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[\\w$.]+");
    return new RegExp(`^${source}$`);
  });
  const matches = (callee: string) => patterns.some((pattern) => pattern.test(callee));
  return {
    id: options.id ?? "log-calls",
    label: options.label ?? (options.loggers ? "Log calls" : "console.log"),
    include: options.include,
    analyze(file) {
      const rows: string[][] = [];
      for (const hunk of file.hunks) {
        for (const [side, mark] of [["added", "+"], ["removed", "−"]] as const) {
          for (const line of hunk[side]) {
            for (const [name] of line.text.matchAll(CALL)) {
              const start = line.text.indexOf(name);
              const callee = name.replace(/\?\./g, ".");
              if (/\bfunction\s+$/.test(line.text.slice(0, start)) || !matches(callee)) continue;
              rows.push([mark, String(line.number), callee, line.text.trim()]);
              break;
            }
          }
        }
      }
      if (rows.length === 0) return undefined;
      const added = rows.filter((row) => row[0] === "+").length;
      const summary = [added && `${added} added`, rows.length - added && `${rows.length - added} removed`].filter(Boolean).join(", ");
      return {
        summary,
        badge: added ? { text: "new", tone: "warn" } : undefined,
        details: [{ type: "table", columns: ["", "Line", "Call", "Code"], rows }],
      };
    },
  };
}
