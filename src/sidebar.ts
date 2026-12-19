// The sidebar added to the HTML page, beside the diagram: the plugins' sections
// as a list (the panel script fills #sections-bar, one row per plugin with its
// count) and a legend of what the node colours and edge styles mean. The
// legend's colours come from the same tables toDot uses. Add it before the
// summary panel, whose script looks for the list.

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
  #sidebar #sections-bar .count {
    min-width: 20px; padding: 0 6px; border-radius: 999px; background: #e4e4e4; color: #444;
    font-size: 11px; font-weight: 600; text-align: center;
  }
  #sidebar ul { list-style: none; margin: 0 0 16px; padding: 0; }
  #sidebar li { display: flex; align-items: center; gap: 10px; padding: 3px 0; }
  #sidebar .swatch { width: 22px; height: 14px; flex: none; box-sizing: border-box; border-radius: 4px; }
  #sidebar .line { width: 22px; flex: none; }
  @media print { #sidebar { display: none; } body { margin-left: 0; } }`;

const SCRIPT = `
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
