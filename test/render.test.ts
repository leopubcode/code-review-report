import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { generateReport } from "../src/index.js";
import { TSCONFIG, fixtureRepo } from "./helpers.js";

const hasDot = spawnSync("dot", ["-V"]).status === 0;

describe.skipIf(!hasDot)("rendering (needs Graphviz's dot)", () => {
  const repo = () =>
    fixtureRepo(
      { "tsconfig.json": TSCONFIG, "src/a.ts": "import { b } from './b';\nexport const a = b;\n", "src/b.ts": "export const b = 1;\n" },
      { "src/b.ts": "export const b = 2;\n" },
    );

  it("renders an SVG with the summaries comment", () => {
    const svg = generateReport({ cwd: repo(), format: "svg" });
    expect(svg).toContain("<svg");
    expect(svg).toMatch(/<!-- depgraphsummaries:[A-Za-z0-9+/=]+ -->/);
  });

  it("renders an HTML page with the panel", () => {
    const html = generateReport({ cwd: repo() });
    expect(html).toContain("<svg");
    expect(html).toContain('<aside id="summary-panel" hidden>');
    expect(html.indexOf("summary-panel")).toBeLessThan(html.indexOf("</body>"));
  });
});
