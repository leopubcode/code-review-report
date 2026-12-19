import { spawnSync } from "node:child_process";
import { packageBin } from "./cruise.js";
import { addClusterDragging } from "./drag.js";
import { addSummaryPanel } from "./panel.js";
import { addSidebar } from "./sidebar.js";

// Renders a dot graph to SVG with Graphviz's dot, which must be on PATH.
export function renderSvg(dot: string): string {
  const result = spawnSync("dot", ["-Tsvg"], { input: dot, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") {
    throw new Error("Graphviz's dot isn't on PATH; install Graphviz (https://graphviz.org/download/), or output dot with --format dot");
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`dot failed (exit code ${result.status}): ${result.stderr}`);
  return result.stdout;
}

// Wraps the SVG in dependency-cruiser's interactive page (hovering a module
// highlights its edges), adds the legend sidebar and the summary panel, and
// makes the directory containers draggable.
export function renderHtml(svg: string): string {
  const result = spawnSync(process.execPath, [packageBin("dependency-cruiser", "depcruise-wrap-stream-in-html")], {
    input: svg,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`wrapping the SVG in HTML failed: ${result.stderr}`);
  return addClusterDragging(addSummaryPanel(addSidebar(result.stdout)));
}
