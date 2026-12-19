import path from "node:path";
import { formatSummary } from "./change-summary.js";
import type { Report } from "./index.js";
import type { EdgeKind, ModuleStatus } from "./types.js";

// The marker before the base64 JSON summaries in the graph comment, which
// Graphviz copies into the SVG for the summary panel to read. It has no "-",
// which Graphviz would escape.
export const SUMMARIES_MARKER = "depgraphsummaries:";

// The marker before the base64 JSON sections of plugins, after the summaries.
export const SECTIONS_MARKER = "depgraphsections:";

// Graphviz's scanner rejects quoted strings longer than 16384 characters, so
// the embedded summaries are written as several strings joined with "+".
const CHUNK_SIZE = 8192;

type Attributes = Record<string, string | number>;

const DIM = "#c8c8c8";
const NODE_STYLES: Record<ModuleStatus, Attributes> = {
  added: { fillcolor: "#ccffcc", color: "#2e7d32", penwidth: 2 },
  modified: { fillcolor: "#ffe0b2", color: "#ef6c00", penwidth: 2 },
  removed: { fillcolor: "#ffcdd2", color: "#c62828", penwidth: 2, style: '"filled,rounded,dashed"' },
  affected: { fillcolor: "#fff9c4", color: "#9e9d24" },
  unchanged: { fillcolor: "#f5f5f5", color: DIM, fontcolor: "#a0a0a0" },
};
const EDGE_STYLES: Record<EdgeKind, Attributes> = {
  added: { color: "#2e7d32", penwidth: 2 },
  removed: { color: "#c62828", penwidth: 2, style: "dashed" },
  impacted: { color: "#555555" },
  unchanged: { color: DIM, arrowsize: 0.4 },
};
const TYPE_ONLY_EDGE: Attributes = { style: "dotted" };
const CHANGED = new Set<ModuleStatus>(["added", "modified", "removed"]);

function attrs(obj: Attributes): string {
  return Object.entries(obj)
    .map(([key, value]) => `${key}=${typeof value === "string" && !value.startsWith('"') ? JSON.stringify(value) : value}`)
    .join(" ");
}

// A Graphviz dot graph of the report: modules clustered by directory, changed
// modules, their dependents and changed imports highlighted, everything else
// dimmed, and imports of types only (which disappear at runtime) dotted.
// Hovering a changed module shows a summary of its changed declarations.
export function toDot({ status, edges, summaries, sections }: Report): string {
  const byDir = new Map<string, string[]>();
  for (const mod of status.keys()) {
    const dir = path.posix.dirname(mod);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir)!.push(mod);
  }

  const embedded = Buffer.from(JSON.stringify(Object.fromEntries(summaries))).toString("base64");
  const embeddedSections = sections.length > 0 ? ` ${SECTIONS_MARKER}${Buffer.from(JSON.stringify(sections)).toString("base64")}` : "";
  const chunks = (SUMMARIES_MARKER + embedded + embeddedSections).match(new RegExp(`.{1,${CHUNK_SIZE}}`, "g"))!;
  const lines = [
    "strict digraph code_review_report {",
    `  comment=${chunks.map((chunk) => `"${chunk}"`).join(" +\n    ")}`,
    '  rankdir=LR splines=true ordering=out fontname="Helvetica-bold" fontsize=9',
    '  node [shape=box style="filled,rounded" fontname=Helvetica fontsize=9 height=0.2]',
    "  edge [arrowhead=normal arrowsize=0.6 penwidth=1]",
  ];
  let i = 0;
  for (const [dir, mods] of [...byDir].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`  subgraph cluster_${i++} {`, `    label=${JSON.stringify(dir)} style=rounded color="#dddddd" fontcolor="#888888"`);
    for (const mod of mods.sort()) {
      const s = status.get(mod)!;
      const summary = summaries.get(mod);
      const tooltip: Attributes = CHANGED.has(s) && summary ? { tooltip: formatSummary(summary) } : {};
      lines.push(`    ${JSON.stringify(mod)} [label=${JSON.stringify(path.posix.basename(mod))} ${attrs({ ...NODE_STYLES[s], ...tooltip })}]`);
    }
    lines.push("  }");
  }
  // Draw dimmed edges first so highlighted ones render on top.
  const order: EdgeKind[] = ["unchanged", "impacted", "removed", "added"];
  for (const { from, to, kind, typeOnly } of [...edges].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    lines.push(`  ${JSON.stringify(from)} -> ${JSON.stringify(to)} [${attrs({ ...EDGE_STYLES[kind], ...(typeOnly ? TYPE_ONLY_EDGE : {}) })}]`);
  }
  const legendEdges: [string, string, Attributes][] = [
    ["code", "imports code", {}],
    ["types", "imports types only", TYPE_ONLY_EDGE],
  ];
  lines.push(
    "  subgraph cluster_legend {",
    '    label="legend" style=rounded color="#dddddd" fontcolor="#888888"',
    ...Object.entries(NODE_STYLES).map(([kind, style]) => `    "legend_${kind}" [label="${kind}" ${attrs(style)}]`),
    ...legendEdges.flatMap(([key, label, style]) => [
      `    "legend_${key}_from" [shape=point width=0.05 style=filled color="#555555" label=""]`,
      `    "legend_${key}" [shape=plaintext style="" label="${label}"]`,
      `    "legend_${key}_from" -> "legend_${key}" [${attrs({ ...EDGE_STYLES.impacted, ...style })}]`,
    ]),
    "  }",
    "}",
    "",
  );
  return lines.join("\n");
}
