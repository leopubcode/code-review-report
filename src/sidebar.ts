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
];

const MARKUP = `
<nav id="sidebar" aria-label="Sidebar">
  <button type="button" class="toggle" aria-label="Toggle sidebar" aria-expanded="true">«</button>
  <div class="body">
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
  body { margin-left: 232px; transition: margin-left 0.15s; }
  body.sidebar-collapsed { margin-left: 40px; }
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
  body > svg { display: block; width: 100%; height: 100vh; overflow: visible; }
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
  #sidebar ul { list-style: none; margin: 0 0 16px; padding: 0; }
  #sidebar li { display: flex; align-items: center; gap: 10px; padding: 3px 0; }
  #sidebar .swatch { width: 22px; height: 14px; flex: none; box-sizing: border-box; border-radius: 4px; }
  #sidebar .line { width: 22px; flex: none; }
  @media print { #sidebar { display: none; } body { margin-left: 0; } }`;

const SCRIPT = `
  // Graphviz gives its SVG a fixed size, which would leave the rest of the
  // window empty: let it fill the window (scaling to fit), but never shrink
  // below its natural size, so large graphs scroll instead.
  const svg = document.querySelector("body > svg");
  if (svg) {
    const px = (value) => parseFloat(value) * (/pt$/.test(value) ? 4 / 3 : 1);
    svg.style.minWidth = px(svg.getAttribute("width")) + "px";
    svg.style.minHeight = px(svg.getAttribute("height")) + "px";
  }
  const sidebar = document.getElementById("sidebar");
  const toggle = sidebar.querySelector(".toggle");
  toggle.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("sidebar-collapsed");
    toggle.textContent = collapsed ? "»" : "«";
    toggle.setAttribute("aria-expanded", String(!collapsed));
  });`;

// Adds the legend sidebar to an HTML page.
export function addSidebar(html: string): string {
  if (!html.includes("</body>")) throw new Error("expected an HTML page with a </body>");
  const sidebar = `${MARKUP}\n<style>${STYLE}\n</style>\n<script>(() => {${SCRIPT}\n})();</script>\n`;
  return html.replace("</body>", () => `${sidebar}</body>`);
}
