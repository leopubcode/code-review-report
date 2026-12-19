import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { addClusterDragging } from "../src/drag.js";

// Two clusters, src/a and src/b, each with a module; a -> b crosses them.
const SVG = `<svg><g class="graph">
  <g class="cluster"><title>cluster_0</title><path d="M0,0" data-box="0,0,100,100"/></g>
  <g class="cluster"><title>cluster_1</title><path d="M0,0" data-box="200,0,100,100"/></g>
  <g class="node" data-box="10,10,20,20"><title>src/a/x.ts</title></g>
  <g class="node" data-box="210,10,20,20"><title>src/b/y.ts</title></g>
  <g class="edge"><title>src/a/x.ts&#45;&gt;src/b/y.ts</title><path d="M30,20C100,20 150,20 210,20"/><polygon points="210,20 205,18 205,22 210,20"/></g>
</g></svg>`;

function page() {
  const dom = new JSDOM(addClusterDragging(`<!doctype html><html><body>${SVG}</body></html>`), { runScripts: "outside-only" });
  const { window } = dom;
  const proto = window.SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getBBox = function (this: Element) {
    const [x, y, width, height] = (this.getAttribute("data-box") ?? this.querySelector("[data-box]")?.getAttribute("data-box") ?? "0,0,0,0").split(",").map(Number);
    return { x, y, width, height };
  };
  (window.document.querySelector("g.graph") as unknown as Record<string, unknown>).getScreenCTM = () => ({ a: 2 });
  window.eval(dom.window.document.querySelector("script")!.textContent!);
  return window;
}

const drag = (window: ReturnType<typeof page>, from: Element, dx: number, dy: number) => {
  const event = (type: string, x: number, y: number) =>
    new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  from.dispatchEvent(event("pointerdown", 0, 0));
  window.dispatchEvent(event("pointermove", dx, dy));
  window.dispatchEvent(event("pointerup", dx, dy));
};

describe("cluster dragging", () => {
  it("moves a cluster with its modules, in graph units", () => {
    const window = page();
    const { document } = window;
    drag(window, document.querySelectorAll("g.cluster path")[0], 20, 10);
    expect(document.querySelectorAll("g.cluster")[0].getAttribute("transform")).toBe("translate(10 5)");
    expect(document.querySelectorAll("g.cluster")[1].getAttribute("transform")).toBe("translate(0 0)");
    expect([...document.querySelectorAll("g.node")].map((n) => n.getAttribute("transform"))).toEqual(["translate(10 5)", "translate(0 0)"]);
  });

  it("stretches edges between a moved and an unmoved module and moves the arrowhead with the target", () => {
    const window = page();
    const { document } = window;
    drag(window, document.querySelectorAll("g.cluster path")[1], 20, 0);
    expect(document.querySelector("g.edge path")!.getAttribute("d")).toBe("M30,20C103.33,20 156.67,20 220,20");
    expect(document.querySelector("g.edge polygon")!.getAttribute("points")).toBe("220,20 215,18 215,22 220,20");
  });

  it("moves edges whole when both ends move", () => {
    const window = page();
    const { document } = window;
    drag(window, document.querySelectorAll("g.cluster path")[0], 20, 0);
    drag(window, document.querySelectorAll("g.cluster path")[1], 20, 0);
    expect(document.querySelector("g.edge path")!.getAttribute("d")).toBe("M40,20C110,20 160,20 220,20");
  });
});
