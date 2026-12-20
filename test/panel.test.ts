import { JSDOM } from "jsdom";
import { TextDecoder } from "node:util";
import { describe, expect, it } from "vitest";
import { addSummaryPanel } from "../src/panel.js";
import type { Summary } from "../src/types.js";

const SUMMARIES: Record<string, Summary> = {
  "src/cart.ts": {
    file: "src/cart.ts",
    status: "modified",
    notes: ["imports changed"],
    changes: [
      {
        change: "modified",
        detail: "signature",
        kind: "function",
        name: "load",
        lines: { added: 3, removed: 1 },
        before: { display: "function load(): LoadResult", short: "", interfaces: [{ name: "LoadResult", text: "interface LoadResult { a: string }" }, { name: "Same", text: "interface Same {}" }] },
        after: { display: "function load(id: string): LoadResult", short: "", interfaces: [{ name: "LoadResult", text: "interface LoadResult { a: number }" }, { name: "Same", text: "interface Same {}" }] },
        members: [],
      },
      {
        change: "modified",
        detail: "body",
        kind: "class",
        name: "Cart",
        lines: { added: 1, removed: 1 },
        before: { display: "class Cart", short: "", interfaces: [] },
        after: { display: "class Cart", short: "", interfaces: [] },
        members: [
          { change: "added", kind: "method", name: "add", lines: { added: 3, removed: 0 }, after: { display: "add(): void", short: "", interfaces: [] }, members: [] },
        ],
      },
    ],
    causes: [{ module: "src/util.ts", status: "added", typeOnly: true, importChange: "added" }],
  },
  "src/util.ts": { file: "src/util.ts", status: "added", notes: [], changes: [] },
  "src/app.ts": { file: "src/app.ts", status: "affected", notes: [], changes: [], causes: [{ module: "src/cart.ts", status: "modified", typeOnly: false }] },
};

function page() {
  const comment = `depgraphsummaries:${Buffer.from(JSON.stringify(SUMMARIES)).toString("base64")}`;
  const nodes = Object.keys(SUMMARIES).map((file) => `<g class="node"><title>${file}</title><text>${file}</text></g>`).join("");
  const html = addSummaryPanel(`<!doctype html><html><body><svg><!-- ${comment} -->${nodes}</svg></body></html>`);
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    beforeParse(window) {
      (window as unknown as { TextDecoder: typeof TextDecoder }).TextDecoder = TextDecoder;
    },
  });
  const { document, MouseEvent, KeyboardEvent } = dom.window;
  const panel = document.getElementById("summary-panel")!;
  const clickNode = (file: string) => {
    const title = [...document.querySelectorAll(".node title")].find((t) => t.textContent === file)!;
    title.parentElement!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };
  const text = (selector: string) => [...panel.querySelectorAll(selector)].map((e) => e.textContent);
  return { document, panel, clickNode, text, MouseEvent, KeyboardEvent };
}

describe("summary panel", () => {
  it("is hidden until a module is clicked", () => {
    const { document, panel, clickNode } = page();
    const display = () => document.defaultView!.getComputedStyle(panel).display;
    expect(panel.hidden).toBe(true);
    // Its own display must not override the hidden attribute.
    expect(display()).toBe("none");
    clickNode("src/cart.ts");
    expect(display()).not.toBe("none");
  });

  it("shows cards for changed entities, with before/after for signature changes", () => {
    const { panel, clickNode, text } = page();
    clickNode("src/cart.ts");
    expect(panel.hidden).toBe(false);
    expect(text("header code")).toEqual(["src/cart.ts"]);
    expect(text(".note")).toEqual(["imports changed"]);
    expect(text(".card > .card-head .name")).toEqual(["load", "Cart", "add"]);
    expect(text(".card-head .badge")).toEqual(["signature changed", "body changed", "added"]);
    expect(text(".lines")[0]).toBe("+3 −1");
    expect(text("pre.before")[0]).toBe("function load(): LoadResult");
    expect(panel.querySelector("pre.after mark")!.textContent).toBe("id: string");
  });

  it("opens changed interfaces and groups unchanged ones behind a chip", () => {
    const { panel, clickNode } = page();
    clickNode("src/cart.ts");
    const changed = panel.querySelector<HTMLDetailsElement>(".compare > details.interface")!;
    expect(changed.open).toBe(true);
    expect(changed.querySelector("summary")!.textContent).toBe("interface LoadResultchanged");
    const group = panel.querySelector<HTMLDetailsElement>("details.interface-group")!;
    expect(group.open).toBe(false);
    expect(group.querySelector(".chip")!.textContent).toBe("1 unchanged interface");
  });

  it("shows the import chain, and opens a module from it", () => {
    const { clickNode, text, panel } = page();
    clickNode("src/app.ts");
    expect(text(".empty")[0]).toContain("It's affected because it imports a changed file");
    expect(text(".causes-title")).toEqual(["Imports leading to changed files"]);
    panel.querySelector<HTMLButtonElement>('.module[data-module="src/cart.ts"]')!.click();
    expect(text("header code")).toEqual(["src/cart.ts"]);
    expect(text(".cause .tag")).toEqual(["types only", "new import"]);
  });

  it("resizes by dragging the handle, within limits, and resets on double click", () => {
    const { document, panel, clickNode, MouseEvent } = page();
    clickNode("src/util.ts");
    const handle = panel.querySelector(".resize-handle")!;
    const fire = (target: EventTarget, type: string, clientY = 0) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY }));
    const size = () => document.body.style.getPropertyValue("--panel-size");
    // jsdom has no layout, so the panel starts at height 0.
    fire(handle, "pointerdown", 500);
    fire(document.defaultView!, "pointermove", 400);
    expect(size()).toBe("100px");
    fire(document.defaultView!, "pointermove", 600);
    expect(size()).toBe("80px");
    fire(document.defaultView!, "pointermove", -5000);
    expect(parseInt(size())).toBe(Math.round(document.defaultView!.innerHeight * 0.8));
    fire(document.defaultView!, "pointerup");
    expect(document.body.classList.contains("resizing-panel")).toBe(false);
    fire(document.defaultView!, "pointermove", 300);
    expect(parseInt(size())).toBe(Math.round(document.defaultView!.innerHeight * 0.8));
    fire(handle, "dblclick");
    expect(size()).toBe("");
  });

  it("leaves the view alone when opening, resizing or closing", () => {
    const { document, panel, clickNode, MouseEvent, KeyboardEvent } = page();
    const view = document.defaultView!;
    let events = 0;
    view.addEventListener("resize", () => events++);
    view.addEventListener("scroll", () => events++);
    clickNode("src/util.ts");
    const handle = panel.querySelector(".resize-handle")!;
    handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientY: 500 }));
    view.dispatchEvent(new MouseEvent("pointermove", { clientY: 300 }));
    view.dispatchEvent(new MouseEvent("pointerup"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(events).toBe(0);
  });

  it("closes with Escape or the close button, not a click outside", () => {
    const { document, panel, clickNode, KeyboardEvent, MouseEvent } = page();
    clickNode("src/util.ts");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.hidden).toBe(true);
    clickNode("src/util.ts");
    panel.querySelector<HTMLButtonElement>(".close")!.click();
    expect(panel.hidden).toBe(true);
    clickNode("src/util.ts");
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(panel.hidden).toBe(false);
    expect(document.body.classList.contains("panel-open")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.body.classList.contains("panel-open")).toBe(false);
  });
});
