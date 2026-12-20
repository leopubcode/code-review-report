import { JSDOM } from "jsdom";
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

  it("keeps the shortcuts collapsed and hides dependency-cruiser's help", () => {
    expect(html).toMatch(/<details class="shortcuts">\s*<summary>Shortcuts<\/summary>/);
    expect(html).not.toContain('<details class="shortcuts" open');
    for (const key of ["Hover", "Right-click", "Esc"]) expect(html).toContain(`<kbd>${key}</kbd>`);
    expect(html).toContain("#button_help, #hints { display: none !important; }");
  });

  it("sizes the graph to fill the window, within its natural size", () => {
    const dom = new JSDOM(addSidebar('<html><body><svg width="75pt" height="30px"></svg></body></html>'), { runScripts: "dangerously" });
    const svg = dom.window.document.querySelector("svg")!;
    expect([svg.style.minWidth, svg.style.minHeight]).toEqual(["100px", "30px"]);
    expect(html).toContain("body > svg { display: block; width: 100%; height: 100vh;");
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
