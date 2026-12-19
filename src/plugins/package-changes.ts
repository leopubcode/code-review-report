import type { Block, Plugin } from "../types.js";

export interface PackageChangesOptions {
  // Globs of the files to scan. Default: every package.json in the project.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;

interface Change {
  name: string;
  change: "added" | "removed" | "updated";
  before?: string;
  after?: string;
}

function parse(text: string | undefined): Record<string, unknown> | undefined | "invalid" {
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : "invalid";
  } catch {
    return "invalid";
  }
}

function entries(manifest: Record<string, unknown> | undefined, field: string): Map<string, string> {
  const value = manifest?.[field];
  if (!value || typeof value !== "object") return new Map();
  return new Map(Object.entries(value).map(([name, entry]) => [name, String(entry)]));
}

function diff(before: Map<string, string>, after: Map<string, string>): Change[] {
  const changes: Change[] = [];
  for (const [name, value] of after) {
    if (!before.has(name)) changes.push({ name, change: "added", after: value });
    else if (before.get(name) !== value) changes.push({ name, change: "updated", before: before.get(name), after: value });
  }
  for (const [name, value] of before) {
    if (!after.has(name)) changes.push({ name, change: "removed", before: value });
  }
  return changes.sort((a, b) => a.name.localeCompare(b.name));
}

// Lists the dependencies (of all kinds) and scripts that changed in
// package.json files: added, removed or updated, with their versions or
// commands.
export function packageChanges(options: PackageChangesOptions = {}): Plugin {
  return {
    id: options.id ?? "package-changes",
    label: options.label ?? "Dependencies and scripts",
    include: options.include ?? ["**/package.json"],
    analyze(file) {
      const before = parse(file.before);
      const after = parse(file.after);
      if (before === "invalid" || after === "invalid") {
        return { summary: "not valid JSON", badge: { text: "invalid", tone: "danger" }, details: [{ type: "text", text: "This package.json couldn't be parsed, so its changes aren't listed." }] };
      }
      const dependencies = DEPENDENCY_FIELDS.flatMap((field) => diff(entries(before, field), entries(after, field)).map((change) => ({ field, ...change })));
      const scripts = diff(entries(before, "scripts"), entries(after, "scripts"));
      if (dependencies.length === 0 && scripts.length === 0) return undefined;

      const count = (changes: Change[]) =>
        (["added", "updated", "removed"] as const).map((kind) => [kind, changes.filter((c) => c.change === kind).length] as const).filter(([, n]) => n).map(([kind, n]) => `${n} ${kind}`).join(", ");
      const details: Block[] = [];
      if (dependencies.length > 0) {
        details.push({
          type: "table",
          columns: ["Dependency", "Type", "Change", "Before", "After"],
          rows: dependencies.map((d) => [d.name, d.field, d.change, d.before ?? "", d.after ?? ""]),
        });
      }
      if (scripts.length > 0) {
        details.push({ type: "table", columns: ["Script", "Change", "Before", "After"], rows: scripts.map((s) => [s.name, s.change, s.before ?? "", s.after ?? ""]) });
      }
      return {
        summary: [dependencies.length > 0 && `dependencies: ${count(dependencies)}`, scripts.length > 0 && `scripts: ${count(scripts)}`].filter(Boolean).join("; "),
        details,
      };
    },
  };
}
