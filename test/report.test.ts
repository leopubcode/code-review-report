import { describe, expect, it } from "vitest";
import { buildReport, toDot } from "../src/index.js";
import { TSCONFIG, fixtureRepo } from "./helpers.js";

const BASE = {
  "tsconfig.json": TSCONFIG,
  "src/app.ts": "import { render } from './page';\nimport type { User } from './types';\nexport const user: User = { name: 'a' };\nrender();\n",
  "src/page.ts": "import { fetchUser } from './api';\nexport function render() {\n  return fetchUser();\n}\n",
  "src/api.ts": "export function fetchUser() {\n  return { name: 'a' };\n}\n",
  "src/types.ts": "export interface User {\n  name: string;\n}\n",
  "src/unused.ts": "export const unused = 1;\n",
  "README.md": "# fixture\n",
};

describe("buildReport", () => {
  it("compares the branch and working tree with where it branched from main", () => {
    const dir = fixtureRepo(
      BASE,
      { "src/api.ts": "import { log } from './log';\nexport function fetchUser(id = 1) {\n  log(id);\n  return { name: 'a' };\n}\n", "src/log.ts": "export function log(value: unknown) {}\n" },
      { "src/unused.ts": null, "README.md": "# changed outside src\n" },
    );
    const report = buildReport({ cwd: dir });

    expect(Object.fromEntries(report.status)).toEqual({
      "src/app.ts": "affected",
      "src/page.ts": "affected",
      "src/api.ts": "modified",
      "src/log.ts": "added",
      "src/types.ts": "unchanged",
      "src/unused.ts": "removed",
    });
    expect(report.edges).toEqual(
      expect.arrayContaining([
        { from: "src/app.ts", to: "src/types.ts", kind: "unchanged", typeOnly: true },
        { from: "src/app.ts", to: "src/page.ts", kind: "impacted", typeOnly: false },
        { from: "src/api.ts", to: "src/log.ts", kind: "added", typeOnly: false },
      ]),
    );

    const api = report.summaries.get("src/api.ts")!;
    expect(api.notes).toEqual(["imports changed"]);
    expect(api.changes).toMatchObject([{ name: "fetchUser", detail: "signature", lines: { added: 2, removed: 1 } }]);
    expect(api.causes).toEqual([{ module: "src/log.ts", status: "added", typeOnly: false, importChange: "added" }]);
    expect(report.summaries.get("src/app.ts")!.causes).toMatchObject([{ module: "src/page.ts", children: [{ module: "src/api.ts" }] }]);
    expect(report.summaries.get("src/types.ts")).toEqual({ file: "src/types.ts", status: "unchanged", notes: [], changes: [] });
  });

  it("embeds the summaries in the dot graph and styles edges", () => {
    const dir = fixtureRepo(BASE, { "src/api.ts": "export function fetchUser() {\n  return { name: 'b' };\n}\n" });
    const report = buildReport({ cwd: dir });
    const dot = toDot(report);

    const comment = /comment=("[^"]*"(?:\s*\+\s*"[^"]*")*)/.exec(dot)![1];
    const embedded = comment.replace(/"\s*\+\s*"/g, "").slice(1, -1).replace("depgraphsummaries:", "");
    const summaries = JSON.parse(Buffer.from(embedded, "base64").toString());
    expect(Object.keys(summaries).sort()).toEqual([...report.status.keys()].sort());
    expect(summaries["src/api.ts"].changes[0].name).toBe("fetchUser");
    expect(dot).toContain('"src/app.ts" -> "src/types.ts" [color="#c8c8c8" arrowsize=0.4 style="dotted"]');
    expect(dot).toMatch(/"src\/api.ts" \[label="api.ts" [^\]]*tooltip="src\/api.ts \(modified\)/);
  });

  it("works on a project in a subdirectory of the repository", () => {
    const dir = fixtureRepo(
      {
        "tsconfig.base.json": TSCONFIG,
        "packages/web/tsconfig.json": JSON.stringify({ extends: "../../tsconfig.base.json" }),
        "packages/web/lib/a.ts": "import { b } from './b';\nexport const a = b;\n",
        "packages/web/lib/b.ts": "export const b = 1;\n",
      },
      { "packages/web/lib/b.ts": "export const b = 'one';\n" },
    );
    const report = buildReport({ cwd: `${dir}/packages/web`, sources: ["lib"] });
    expect(Object.fromEntries(report.status)).toEqual({ "lib/a.ts": "affected", "lib/b.ts": "modified" });
    // The base revision is type-checked with its tsconfig chain too: the
    // literal type of `b` shows the strict settings resolved.
    expect(report.summaries.get("lib/b.ts")!.changes[0].before!.display).toBe("export const b: 1");
  });

  it("handles source directories that don't exist at the base revision", () => {
    const dir = fixtureRepo({ "README.md": "# empty\n" }, { "tsconfig.json": TSCONFIG, "src/new.ts": "export const created = true;\n" });
    const report = buildReport({ cwd: dir });
    expect(Object.fromEntries(report.status)).toEqual({ "src/new.ts": "added" });
    expect(report.summaries.get("src/new.ts")!.changes).toMatchObject([{ change: "added", name: "created" }]);
  });

  it("explains a missing base", () => {
    const dir = fixtureRepo(BASE);
    expect(() => buildReport({ cwd: dir, base: "develop" })).toThrow(/can't find where HEAD branched from "develop"/);
  });
});
