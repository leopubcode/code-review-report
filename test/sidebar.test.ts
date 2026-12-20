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

  it("zooms the graph relative to its natural size", () => {
    const dom = new JSDOM(addSidebar('<html><body><svg width="75pt" height="30px"></svg></body></html>'), { runScripts: "dangerously" });
    const { document } = dom.window;
    const svg = document.querySelector("svg")!;
    const level = document.querySelector(".zoom .level")!;
    const click = (zoom: string) => document.querySelector<HTMLElement>(`[data-zoom="${zoom}"]`)!.click();
    // jsdom has no layout, so the fit falls back to the natural size.
    expect([svg.style.width, svg.style.height, level.textContent]).toEqual(["100px", "30px", "100%"]);
    click("in");
    expect([svg.style.width, svg.style.height, level.textContent]).toEqual(["125px", "37.5px", "125%"]);
    click("out");
    click("out");
    expect(svg.style.width).toBe("80px");
    click("fit");
    expect(svg.style.width).toBe("100px");
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "+" }));
    expect(level.textContent).toBe("125%");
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
