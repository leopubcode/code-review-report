// The sidebar added to the HTML page, beside the diagram: the plugins' sections
// as a list (the panel script fills #sections-bar, one row per plugin with its
// count), a legend of what the node colours and edge styles mean, and the
// page's shortcuts, collapsed until clicked. The legend's colours come from
// the same tables toDot uses. The shortcuts replace dependency-cruiser's help
// button and hints box, which stay in the page (its script wires them up) but
// are hidden. Add the sidebar before the summary panel, whose script looks
// for the plugin list.

import { EDGE_STYLES, NODE_STYLES, TYPE_ONLY_EDGE } from "./dot.js";
import type { ModuleStatus } from "./types.js";

const NODE_LABELS: Record<ModuleStatus, string> = {
  added: "Added file",
  modified: "Modified file",
  removed: "Removed file",
  affected: "Imports a changed file",
  unchanged: "Unchanged",
};
const EDGES: [string, string, Record<string, string | number>][] = [
  ["added", "New import", EDGE_STYLES.added],
  ["removed", "Removed import", EDGE_STYLES.removed],
  ["impacted", "Import leading to a change", EDGE_STYLES.impacted],
  ["unchanged", "Unrelated import", EDGE_STYLES.unchanged],
  ["types", "Imports types only", { ...EDGE_STYLES.impacted, ...TYPE_ONLY_EDGE }],
];

const css = (value: string | number | undefined, fallback: string) => String(value ?? fallback).replaceAll('"', "");

function nodeItem(status: ModuleStatus): string {
  const s = NODE_STYLES[status];
  const dashed = css(s.style, "").includes("dashed") ? "dashed" : "solid";
  return `<li><span class="swatch" style="background:${css(s.fillcolor, "#fff")};border:${s.penwidth ?? 1}px ${dashed} ${css(s.color, "#888")}"></span>${NODE_LABELS[status]}</li>`;
}

function edgeItem([, label, s]: (typeof EDGES)[number]): string {
  const style = css(s.style, "solid");
  return `<li><span class="line" style="border-top:${s.penwidth ?? 1}px ${style} ${css(s.color, "#555")}"></span>${label}</li>`;
}

const SHORTCUTS = [
  ["Hover", "highlight a module's edges"],
  ["Click", "show what changed in a module"],
  ["Right-click", "pin the highlight"],
  ["Esc", "clear the highlight and close the panel"],
  ["Drag", "pan: on the background, with the middle button, or anywhere with Space held"],
  ["Ctrl/⌘ + scroll", "zoom at the cursor (or pinch)"],
  ["+ / −", "zoom in / out"],
  ["0", "fit the whole diagram in the window"],
];

const MARKUP = `
<nav id="sidebar" aria-label="Sidebar">
  <button type="button" class="toggle" aria-label="Toggle sidebar" aria-expanded="true">«</button>
  <div class="body">
    <h2>View</h2>
    <div class="zoom" role="group" aria-label="Zoom">
      <button type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out (-)">−</button>
      <span class="level" aria-live="polite">100%</span>
      <button type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in (+)">+</button>
      <button type="button" data-zoom="fit" title="Fit the whole diagram in the window (0)">Fit</button>
    </div>
    <div id="plugins" hidden>
      <h2>Plugins</h2>
      <ul id="sections-bar"></ul>
    </div>
    <h2>Legend</h2>
    <h3>Files</h3>
    <ul>${(Object.keys(NODE_STYLES) as ModuleStatus[]).map(nodeItem).join("")}</ul>
    <h3>Imports</h3>
    <ul>${EDGES.map(edgeItem).join("")}</ul>
    <details class="shortcuts">
      <summary>Shortcuts</summary>
      <ul>${SHORTCUTS.map(([key, what]) => `<li><kbd>${key}</kbd>${what}</li>`).join("")}</ul>
    </details>
  </div>
</nav>`;

const STYLE = `
  body { --sidebar-edge: 216px; margin-left: calc(var(--sidebar-edge) + 16px); transition: margin-left 0.15s; }
  body.sidebar-collapsed { --sidebar-edge: 40px; }
  #sidebar {
    position: fixed; top: 0; left: 0; bottom: 0; z-index: 5; width: 216px; box-sizing: border-box;
    padding: 12px 16px; overflow: auto; border-right: 1px solid #ddd; background: #fafafa; color: #222;
    font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, sans-serif;
  }
  body.sidebar-collapsed #sidebar { width: 40px; padding: 12px 6px; overflow: hidden; }
  body.sidebar-collapsed #sidebar .body { display: none; }
  #sidebar .toggle { float: right; border: 0; background: none; cursor: pointer; font-size: 16px; color: #666; }
  #sidebar h2 { margin: 0 0 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #777; }
  #sidebar h3 { margin: 0 0 4px; font-size: 12px; font-weight: 600; color: #444; }
  #sidebar #sections-bar li { padding: 0; }
  #sidebar #sections-bar button {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 4px 8px;
    border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
  }
  #sidebar #sections-bar button:hover { background: #eee; }
  #sidebar #sections-bar button.none { color: #aaa; }
  #sidebar #sections-bar button.none .count { background: #f0f0f0; color: #aaa; }
  #sidebar #sections-bar .count {
    min-width: 20px; padding: 0 6px; border-radius: 999px; background: #e4e4e4; color: #444;
    font-size: 11px; font-weight: 600; text-align: center;
  }
  body > svg { display: block; overflow: visible; }
  body > svg g.graph > polygon { cursor: grab; }
  body.pan-ready, body.pan-ready * { cursor: grab !important; }
  body.panning, body.panning * { cursor: grabbing !important; user-select: none; }
  #button_help, #hints { display: none !important; }
  #sidebar .shortcuts summary {
    margin-bottom: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;
    color: #777; cursor: pointer; list-style: none;
  }
  #sidebar .shortcuts summary::-webkit-details-marker { display: none; }
  #sidebar .shortcuts summary::before { content: "▸ "; }
  #sidebar .shortcuts[open] summary::before { content: "▾ "; }
  #sidebar .shortcuts li { display: block; }
  #sidebar kbd {
    display: inline-block; margin-right: 6px; padding: 0 6px; border: 1px solid #ccc; border-radius: 4px;
    background: #fff; font: 600 11px ui-monospace, Menlo, monospace;
  }
  #sidebar .zoom { display: flex; align-items: center; gap: 4px; margin-bottom: 16px; }
  #sidebar .zoom button {
    min-width: 28px; padding: 2px 8px; border: 1px solid #ccc; border-radius: 6px; background: #fff; color: inherit;
    font: inherit; cursor: pointer;
  }
  #sidebar .zoom button:hover { background: #eee; }
  #sidebar .zoom .level { min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; color: #555; }
  #sidebar ul { list-style: none; margin: 0 0 16px; padding: 0; }
  #sidebar li { display: flex; align-items: center; gap: 10px; padding: 3px 0; }
  #sidebar .swatch { width: 22px; height: 14px; flex: none; box-sizing: border-box; border-radius: 4px; }
  #sidebar .line { width: 22px; flex: none; }
  @media print { #sidebar { display: none; } body { margin-left: 0; } }`;

const SCRIPT = `
  // Zoom. Graphviz gives its SVG a fixed size; here it's resized by a scale
  // relative to that natural size. It starts fitted, so the whole diagram is
  // on one screen, and stays fitted when the window or sidebar changes until
  // the user zooms by hand. Zooming keeps the point under the cursor (or the
  // middle of the window) in place.
  const svg = document.querySelector("body > svg");
  const level = document.querySelector("#sidebar .zoom .level");
  const MIN_SCALE = 0.05, MAX_SCALE = 4, STEP = 1.25, MARGIN = 16;
  let scale = 1, fitted = true;
  const px = (value) => parseFloat(value) * (/pt$/.test(value) ? 4 / 3 : 1);
  const natural = svg && { width: px(svg.getAttribute("width")), height: px(svg.getAttribute("height")) };

  function fitScale() {
    const width = document.body.clientWidth, height = window.innerHeight - MARGIN;
    if (!(width > 0 && height > 0)) return 1;
    return Math.min(2, width / natural.width, height / natural.height);
  }
  function apply(next) {
    scale = Math.min(MAX_SCALE, Math.max(Math.min(MIN_SCALE, fitScale()), next));
    svg.style.width = natural.width * scale + "px";
    svg.style.height = natural.height * scale + "px";
    level.textContent = Math.round(scale * 100) + "%";
  }
  function fit() {
    fitted = true;
    apply(fitScale());
  }
  function zoomTo(next, x, y) {
    const before = svg.getBoundingClientRect();
    fitted = false;
    apply(next);
    const after = svg.getBoundingClientRect();
    if (!before.width || !after.width) return;
    const cx = x ?? window.innerWidth / 2, cy = y ?? window.innerHeight / 2;
    window.scrollBy(
      after.left + ((cx - before.left) / before.width) * after.width - cx,
      after.top + ((cy - before.top) / before.height) * after.height - cy,
    );
  }
  if (svg) {
    fit();
    window.addEventListener("resize", () => fitted && fit());
    document.querySelector("#sidebar .zoom").addEventListener("click", (event) => {
      const action = event.target.closest("[data-zoom]")?.dataset.zoom;
      if (action === "fit") fit();
      else if (action) zoomTo(action === "in" ? scale * STEP : scale / STEP);
    });
    // Ctrl/⌘ + scroll, which is also how a trackpad pinch arrives.
    window.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(scale * Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY);
    }, { passive: false });
    document.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
      if (event.key === "+" || event.key === "=") zoomTo(scale * STEP);
      else if (event.key === "-") zoomTo(scale / STEP);
      else if (event.key === "0") fit();
    });
    // Pan by dragging the background, or anywhere with the middle button or
    // with Space held (which takes priority over dragging a container).
    let space = false, panning = null, moved = false;
    const ignoresPan = (target) => target.closest("#sidebar, #summary-panel, .node, .edge, .cluster, a, button, details, input, textarea");
    window.addEventListener("pointerdown", (event) => {
      const target = event.target;
      const grabbed = event.button === 1 || (event.button === 0 && (space || !ignoresPan(target)));
      if (!grabbed || (event.button !== 1 && target.closest("#sidebar, #summary-panel"))) return;
      event.preventDefault();
      event.stopPropagation();
      panning = { x: event.clientX, y: event.clientY };
      moved = false;
      document.body.classList.add("panning");
    }, true);
    window.addEventListener("pointermove", (event) => {
      if (!panning) return;
      const dx = event.clientX - panning.x, dy = event.clientY - panning.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      window.scrollBy(-dx, -dy);
      panning = { x: event.clientX, y: event.clientY };
    });
    const stopPanning = () => {
      panning = null;
      document.body.classList.remove("panning");
    };
    window.addEventListener("pointerup", stopPanning);
    window.addEventListener("pointercancel", stopPanning);
    // The click ending a pan mustn't also select or dismiss anything.
    window.addEventListener("click", (event) => {
      if (!moved) return;
      moved = false;
      event.stopPropagation();
    }, true);
    // A middle click would otherwise start the browser's own autoscroll.
    window.addEventListener("mousedown", (event) => event.button === 1 && event.preventDefault());
    document.addEventListener("keydown", (event) => {
      if (event.key !== " " || /^(INPUT|TEXTAREA|BUTTON|SUMMARY)$/.test(event.target.tagName)) return;
      event.preventDefault();
      space = true;
      document.body.classList.add("pan-ready");
    });
    const release = () => {
      space = false;
      document.body.classList.remove("pan-ready");
    };
    document.addEventListener("keyup", (event) => event.key === " " && release());
    window.addEventListener("blur", release);
  }
  const sidebar = document.getElementById("sidebar");
  const toggle = sidebar.querySelector(".toggle");
  toggle.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("sidebar-collapsed");
    toggle.textContent = collapsed ? "»" : "«";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    // The page's margin animates; refit once it has settled.
    if (svg) setTimeout(() => fitted && fit(), 200);
  });`;

// Adds the legend sidebar to an HTML page.
export function addSidebar(html: string): string {
  if (!html.includes("</body>")) throw new Error("expected an HTML page with a </body>");
  const sidebar = `${MARKUP}\n<style>${STYLE}\n</style>\n<script>(() => {${SCRIPT}\n})();</script>\n`;
  return html.replace("</body>", () => `${sidebar}</body>`);
}
