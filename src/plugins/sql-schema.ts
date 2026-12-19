import type { Block, Plugin } from "../types.js";

const OPERATIONS: [RegExp, (m: RegExpExecArray) => [string, string]][] = [
  [/^create\s+(?:unique\s+)?(table|index|view|type|schema)\s+(?:if\s+not\s+exists\s+)?([\w."`]+)/i, (m) => [`CREATE ${m[1].toUpperCase()}`, m[2]]],
  [/^drop\s+(table|index|view|type|schema)\s+(?:if\s+exists\s+)?([\w."`]+)/i, (m) => [`DROP ${m[1].toUpperCase()}`, m[2]]],
  [/^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."`]+)\s+(add\s+column|add\s+constraint|add|drop\s+column|drop\s+constraint|alter\s+column|rename\s+to|rename\s+column|rename)\s+(?:if\s+(?:not\s+)?exists\s+)?([\w."`]+)?/i,
    (m) => [`ALTER TABLE ${m[2].toUpperCase().replace(/\s+/g, " ")}`, m[3] ? `${m[1]}.${m[3]}` : m[1]]],
  [/^truncate\s+(?:table\s+)?([\w."`]+)/i, (m) => ["TRUNCATE", m[1]]],
];

// Reports SQL statements that change the database schema in changed .sql
// files: the statements added by the change (or all of an added or removed
// file's).
export const sqlSchemaChanges: Plugin = {
  id: "sql-schema",
  label: "DB schema changes",
  include: ["**/*.sql"],
  analyze(file) {
    const text =
      file.status === "removed" ? file.before ?? "" : file.status === "added" ? file.after ?? "" : file.hunks.flatMap((h) => h.added.map((l) => l.text)).join("\n");
    const statements = text
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/--.*$/gm, "")
      .split(";")
      .map((s) => s.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    const rows: string[][] = [];
    for (const statement of statements) {
      for (const [pattern, describe] of OPERATIONS) {
        const match = pattern.exec(statement);
        if (match) {
          rows.push([...describe(match), statement]);
          break;
        }
      }
    }
    if (rows.length === 0) return undefined;
    const destructive = rows.some(([op]) => /^(DROP|TRUNCATE)|DROP/.test(op));
    const verb = file.status === "removed" ? "removed migration: " : "";
    const details: Block[] = [{ type: "table", columns: ["Operation", "Object", "Statement"], rows }];
    return {
      summary: verb + rows.slice(0, 3).map(([op, object]) => `${op} ${object}`).join("; ") + (rows.length > 3 ? ` (+${rows.length - 3} more)` : ""),
      badge: destructive ? { text: "destructive", tone: "danger" } : undefined,
      details,
    };
  },
};
