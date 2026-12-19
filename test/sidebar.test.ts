import { describe, expect, it } from "vitest";
import { toDot } from "../src/dot.js";
import { addSidebar } from "../src/sidebar.js";

describe("addSidebar", () => {
  const html = addSidebar("<html><body><svg></svg></body></html>");

  it("lists every file status and import style before the closing body", () => {
    expect(html.indexOf('<nav id="sidebar"')).toBeLessThan(html.indexOf("</body>"));
    for (const label of ["Added file", "Modified file", "Removed file", "Imports a changed file", "Unchanged", "New import", "Imports types only"]) {
      expect(html).toContain(label);
    }
  });

  it("rejects a page without a body", () => {
    expect(() => addSidebar("<html></html>")).toThrow();
  });
});

describe("toDot", () => {
  it("no longer draws the legend inside the graph", () => {
    const dot = toDot({ status: new Map([["a.ts", "added"]]), edges: [], summaries: new Map() } as never);
    expect(dot).not.toContain("legend");
  });
});
