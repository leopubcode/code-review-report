import { describe, expect, it } from "vitest";
import { formatSummary, lineChanges, outlineFiles, summarizeChange } from "../src/change-summary.js";
import type { FileStatus } from "../src/types.js";
import { TSCONFIG, tempDir, writeFiles } from "./helpers.js";

// Summarises the change to one file between two versions of its source.
function summarize(before: string | null, after: string | null, file = "src/file.ts") {
  const outline = (source: string | null) => {
    if (source === null) return undefined;
    const dir = tempDir();
    writeFiles(dir, { "tsconfig.json": TSCONFIG, [file]: source });
    return outlineFiles(dir, [file], "tsconfig.json").get(file);
  };
  const status: FileStatus = before === null ? "added" : after === null ? "removed" : "modified";
  return summarizeChange(file, status, outline(before), outline(after));
}

describe("summarizeChange", () => {
  it("reports a changed signature with its before and after versions", () => {
    const { changes } = summarize(
      "export function total(a: number, b: number) {\n  return a + b;\n}\n",
      "export function total(a: number, b: number, c = 0) {\n  return a + b + c;\n}\n",
    );
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ change: "modified", detail: "signature", kind: "function", name: "total" });
    expect(changes[0].before!.display).toBe("export function total(a: number, b: number): number");
    expect(changes[0].after!.display).toBe("export function total(a: number, b: number, c?: number): number");
    expect(changes[0].lines).toEqual({ added: 2, removed: 2 });
  });

  it("reports a body change with line counts", () => {
    const { changes } = summarize(
      "export function greet(name: string) {\n  return 'hi ' + name;\n}\n",
      "export function greet(name: string) {\n  const greeting = 'hello';\n  return greeting + ' ' + name;\n}\n",
    );
    expect(changes).toMatchObject([{ change: "modified", detail: "body", name: "greet", lines: { added: 2, removed: 1 } }]);
  });

  it("ignores comment and formatting changes", () => {
    const summary = summarize("export const a = 1;\n", "// The answer.\nexport const a   =   1;\n");
    expect(summary.changes).toEqual([]);
    expect(summary.notes).toEqual(["no top-level declarations changed"]);
  });

  it("reports an inferred type change when only a dependency changed", () => {
    const dir = tempDir();
    writeFiles(dir, { "tsconfig.json": TSCONFIG, "src/dep.ts": "export const value = 1;\n", "src/file.ts": "import { value } from './dep';\nexport const copy = value;\n" });
    const before = outlineFiles(dir, ["src/file.ts"], "tsconfig.json").get("src/file.ts");
    writeFiles(dir, { "src/dep.ts": "export const value = 'one';\n" });
    const after = outlineFiles(dir, ["src/file.ts"], "tsconfig.json").get("src/file.ts");
    const { changes } = summarizeChange("src/file.ts", "modified", before, after);
    expect(changes).toMatchObject([{ change: "modified", detail: "inferred type", name: "copy", lines: { added: 0, removed: 0 } }]);
    expect(changes[0].before!.display).toBe("export const copy: 1");
    expect(changes[0].after!.display).toBe('export const copy: "one"');
  });

  it("reports added and removed entities, and changed class members", () => {
    const { changes } = summarize(
      "export class Cart {\n  items: string[] = [];\n  clear() {\n    this.items = [];\n  }\n}\nexport const old = 1;\n",
      "export class Cart {\n  items: string[] = [];\n  clear() {\n    this.items.length = 0;\n  }\n  add(item: string) {\n    this.items.push(item);\n  }\n}\nexport type Id = string;\n",
    );
    expect(changes.map((c) => [c.change, c.name])).toEqual([
      ["modified", "Cart"],
      ["added", "Id"],
      ["removed", "old"],
    ]);
    expect(changes[0].members.map((m) => [m.change, m.detail, m.name])).toEqual([
      ["modified", "body", "clear"],
      ["added", undefined, "add"],
    ]);
    expect(changes[2].lines).toEqual({ added: 0, removed: 1 });
  });

  it("extracts large object types as interfaces", () => {
    const { changes } = summarize(
      null,
      "export function load(options: { url: string; retries: number; timeoutMs: number }) {\n  return { status: 200, body: options.url, headers: new Map<string, string>() };\n}\n",
    );
    expect(changes[0].after!.display).toBe("export function load(options: LoadOptions): LoadResult");
    expect(changes[0].after!.interfaces.map((i) => i.name)).toEqual(["LoadOptions", "LoadResult"]);
    expect(changes[0].after!.interfaces[0].text).toContain("retries: number;");
  });

  it("sorts unions so the checker's order doesn't show as a change", () => {
    const { changes } = summarize(
      "export function pick(flag: boolean) {\n  return flag ? 'a' : null;\n}\n",
      "export function pick(flag: boolean) {\n  return flag ? 'a' : null;\n}\nexport const b = 'b' as 'b' | 'a';\n",
    );
    expect(changes.map((c) => c.name)).toEqual(["b"]);
    expect(changes[0].after!.display).toBe('export const b: "a" | "b"');
  });

  it("reports non-script files without detail", () => {
    expect(summarizeChange("src/styles.css", "modified")).toEqual({ file: "src/styles.css", status: "modified", notes: [], changes: [] });
  });

  it("formats a summary as text for tooltips", () => {
    const text = formatSummary(summarize("export const a = 1;\n", "export const a = 2;\n"));
    expect(text).toContain("src/file.ts (modified)");
    expect(text).toContain("± export const a: 2 (+1 -1 lines)");
    expect(text).toContain("was: export const a: 1");
  });
});

describe("lineChanges", () => {
  it("counts lines by their longest common subsequence", () => {
    expect(lineChanges("a\nb\nc\nd", "a\nx\nc\nd\ne")).toEqual({ added: 2, removed: 1 });
    expect(lineChanges("", "a\nb")).toEqual({ added: 2, removed: 0 });
    expect(lineChanges("a  \nb", "a\nb")).toEqual({ added: 0, removed: 0 });
  });
});
