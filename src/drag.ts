// Makes the directory containers of the HTML page draggable. Graphviz doesn't
// nest a cluster's modules inside it, so each module is assigned to the
// clusters whose box contains it. Dragging a cluster moves it with its modules
// and any clusters inside it; edges between moved and unmoved modules are
// stretched, with their control points following linearly from one end to the
// other, so they stay attached.

// Adds the dragging script to an HTML page containing the report's SVG.
export function addClusterDragging(html: string): string {
  if (!html.includes("</body>")) throw new Error("expected an HTML page with a </body>");
  const script = `<script>(${dragScript.toString()})();</script>\n`;
  return html.replace("</body>", () => `${script}</body>`);
}

// Runs in the browser, embedded by its source: it must not refer to anything
// outside itself except types.
function dragScript(): void {
  type Point = { x: number; y: number };
  type Box = { x0: number; y0: number; x1: number; y1: number };
  type Shape = { el: SVGGraphicsElement; offsets: Point[] };
  const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/g;
  const EPSILON = 0.5;

  const svg = document.querySelector("svg");
  const graph = svg?.querySelector<SVGGElement>("g.graph");
  if (!svg || !graph) return;

  function boxOf(el: SVGGraphicsElement): Box {
    const { x, y, width, height } = el.getBBox();
    return { x0: x, y0: y, x1: x + width, y1: y + height };
  }
  const contains = (outer: Box, inner: Box) =>
    outer.x0 - EPSILON <= inner.x0 && outer.y0 - EPSILON <= inner.y0 && inner.x1 <= outer.x1 + EPSILON && inner.y1 <= outer.y1 + EPSILON;
  const titleOf = (el: Element) => el.querySelector("title")?.textContent ?? "";

  const clusters = [...svg.querySelectorAll<SVGGElement>("g.cluster")].map((el) => {
    const shape = el.querySelector<SVGGraphicsElement>("path, polygon");
    return { el, shape, box: boxOf(shape ?? el), delta: { x: 0, y: 0 } };
  });
  // The indexes of the clusters containing each cluster or module.
  const parents = clusters.map((c, i) => clusters.flatMap((p, j) => (j !== i && contains(p.box, c.box) && !contains(c.box, p.box) ? [j] : [])));
  const nodes = new Map<string, { el: SVGGraphicsElement; parents: number[] }>();
  for (const el of svg.querySelectorAll<SVGGElement>("g.node")) {
    const box = boxOf(el);
    nodes.set(titleOf(el), { el, parents: clusters.flatMap((c, j) => (contains(c.box, box) ? [j] : [])) });
  }
  const edges = [...svg.querySelectorAll<SVGGElement>("g.edge")].map((el) => {
    const [from, to] = titleOf(el).split("->");
    const path = el.querySelector("path");
    const arrow = el.querySelector("polygon");
    return { el, from: nodes.get(from), to: nodes.get(to), path, d: path?.getAttribute("d") ?? "", arrow, points: arrow?.getAttribute("points") ?? "" };
  });

  const sum = (indexes: number[]): Point => ({
    x: indexes.reduce((total, i) => total + clusters[i].delta.x, 0),
    y: indexes.reduce((total, i) => total + clusters[i].delta.y, 0),
  });

  // Rewrites the coordinate pairs of a path or polygon, the nth pair moved by
  // offset(n).
  function shift(text: string, offset: (n: number) => Point): string {
    let count = 0;
    return text.replace(NUMBER, (value) => {
      const n = Math.floor(count / 2);
      const moved = Number(value) + (count++ % 2 === 0 ? offset(n).x : offset(n).y);
      return String(Math.round(moved * 100) / 100);
    });
  }

  function update(): void {
    clusters.forEach((c, i) => {
      const { x, y } = sum([i, ...parents[i]]);
      c.el.setAttribute("transform", `translate(${x} ${y})`);
    });
    for (const { el, parents } of nodes.values()) {
      const { x, y } = sum(parents);
      el.setAttribute("transform", `translate(${x} ${y})`);
    }
    for (const edge of edges) {
      if (!edge.from || !edge.to) continue;
      const a = sum(edge.from.parents);
      const b = sum(edge.to.parents);
      if (edge.path) {
        // Bezier control points: the first pair at the source, the last at the target.
        const pairs = (edge.d.match(NUMBER)?.length ?? 0) / 2;
        edge.path.setAttribute("d", shift(edge.d, (n) => {
          const t = pairs > 1 ? n / (pairs - 1) : 1;
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }));
      }
      edge.arrow?.setAttribute("points", shift(edge.points, () => b));
    }
  }

  clusters.forEach((cluster, i) => {
    const handle = cluster.shape ?? cluster.el;
    handle.style.pointerEvents = "all";
    handle.style.cursor = "grab";
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      // Graphviz scales the graph, so convert screen pixels to graph units.
      const scale = graph.getScreenCTM()?.a || 1;
      let last = { x: event.clientX, y: event.clientY };
      handle.style.cursor = "grabbing";
      const move = (e: PointerEvent) => {
        cluster.delta.x += (e.clientX - last.x) / scale;
        cluster.delta.y += (e.clientY - last.y) / scale;
        last = { x: e.clientX, y: e.clientY };
        update();
      };
      const stop = () => {
        handle.style.cursor = "grab";
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    });
  });
}
