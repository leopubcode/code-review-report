// The panel added to the HTML page: clicking a module shows its change
// summary, one card per changed top-level entity, coloured by kind of change,
// with changed signatures shown before/after side by side. Large object types
// in signatures are shown as separate interfaces below them; changed ones are
// open, and the rest are collapsed, grouped behind a single chip. Modules
// without changes get a panel saying so. For affected and modified modules,
// the tree of imports leading to (other) changed modules is shown, each module
// clickable. The summaries are read from the graph comment toDot embeds.

import type { Block, Cause, Change, ChangeDetail, ExtractedInterface, ModuleStatus, Section, Summary } from "./types.js";

const MARKUP = `
<aside id="summary-panel" hidden>
  <div class="resize-handle" role="separator" aria-orientation="horizontal" aria-label="Resize panel" tabindex="0" title="Drag to resize, double-click to reset"></div>
  <div class="scroller">
    <button type="button" class="close" aria-label="Close">×</button>
    <div class="content"></div>
  </div>
</aside>`;

// The panel is docked to the bottom of the window, beside the sidebar, so the
// diagram stays usable above it; the page gets matching room at the bottom
// while it's open, and the scrollbar's space is always reserved so the page
// doesn't shift sideways when that room makes it scrollable.
const STYLE = `
  html { scrollbar-gutter: stable; }
  body { --panel-size: max(40vh, 120px); --panel-height: min(var(--panel-size), 80vh); }
  body.panel-open { padding-bottom: var(--panel-height); }
  #summary-panel {
    --added: #2e7d32; --added-bg: #edf7ee;
    --removed: #c62828; --removed-bg: #fdecec;
    --modified: #e65100; --modified-bg: #fff4e5;
    --affected: #9e9d24; --unchanged: #888;
    position: fixed; left: var(--sidebar-edge, 0px); right: 0; bottom: 0; z-index: 10;
    height: var(--panel-height); display: flex; flex-direction: column; overflow: hidden; transition: left 0.15s;
    box-sizing: border-box;
    background: #fff; color: #222; box-shadow: 0 -4px 16px rgb(0 0 0 / 0.12);
    font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, sans-serif;
  }
  /* Without this, the display above would override the hidden attribute. */
  #summary-panel[hidden] { display: none; }
  /* The panel is a frame holding the handle, which is its top edge, and below it the part that scrolls. The
     handle draws the border itself, so the highlight lands exactly on the edge, and a small grip shows it
     can be dragged. */
  #summary-panel .resize-handle {
    position: relative; flex: none; box-sizing: border-box; height: 12px; border-top: 1px solid #ccc; background: #fff;
    cursor: ns-resize; touch-action: none;
  }
  #summary-panel .resize-handle::before {
    content: ""; position: absolute; top: 3px; left: 50%; width: 36px; height: 4px; margin-left: -18px;
    border-radius: 2px; background: #c4c4c4;
  }
  #summary-panel .resize-handle:hover, #summary-panel .resize-handle:focus-visible, body.resizing-panel #summary-panel .resize-handle {
    border-top: 2px solid #4a90d9; outline: none;
  }
  #summary-panel .resize-handle:hover::before, #summary-panel .resize-handle:focus-visible::before,
  body.resizing-panel #summary-panel .resize-handle::before { background: #4a90d9; }
  #summary-panel .scroller { flex: 1; min-height: 0; overflow: auto; padding: 0 16px 12px; }
  body.resizing-panel, body.resizing-panel * { cursor: ns-resize !important; user-select: none; }
  #summary-panel .close {
    position: sticky; top: 0; float: right; margin: 0 -6px 0 8px; border: 0; background: none; font-size: 20px; cursor: pointer; color: #666;
  }
  #summary-panel header { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; flex-wrap: wrap; }
  #summary-panel header code { font-weight: 600; font-size: 13px; word-break: break-all; }
  #summary-panel .badge {
    padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; color: #fff; white-space: nowrap;
  }
  #summary-panel .notes { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
  #summary-panel .note { padding: 2px 8px; border-radius: 6px; background: #f1f1f1; color: #555; font-size: 12px; }
  #summary-panel .empty { color: #777; font-style: italic; }
  #summary-panel .card {
    margin-top: 8px; border: 1px solid; border-left-width: 4px; border-radius: 6px; padding: 8px 10px;
  }
  #summary-panel .card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
  #summary-panel .kind { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #666; }
  #summary-panel .name { font-family: ui-monospace, Menlo, monospace; font-weight: 600; }
  #summary-panel .card-head .badge { margin-left: auto; }
  #summary-panel .causes-title { margin: 12px 0 4px; font-size: 12px; color: #444; }
  #summary-panel ul.causes { list-style: none; margin: 0; padding-left: 0; }
  #summary-panel ul.causes ul.causes { margin-left: 5px; padding-left: 14px; border-left: 1px solid #ddd; }
  #summary-panel .cause { display: flex; align-items: center; gap: 6px; padding: 2px 0; flex-wrap: wrap; }
  #summary-panel .cause .module {
    border: 0; padding: 0; background: none; cursor: pointer; color: #222;
    font: 12px ui-monospace, Menlo, monospace; text-decoration: underline dotted #aaa; text-underline-offset: 3px;
  }
  #summary-panel .cause .module:hover { color: #000; text-decoration-color: #444; }
  #summary-panel .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
  #summary-panel .dot.added { background: var(--added); }
  #summary-panel .dot.removed { background: var(--removed); }
  #summary-panel .dot.modified { background: var(--modified); }
  #summary-panel .dot.affected { background: var(--affected); }
  #summary-panel .cause-status { font-size: 11px; color: #777; }
  #summary-panel .tag { padding: 0 6px; border-radius: 4px; background: #f1f1f1; color: #666; font-size: 10px; }
  #summary-panel .tag.import-added { background: var(--added-bg); color: var(--added); }
  #summary-panel .tag.import-removed { background: var(--removed-bg); color: var(--removed); }
  #summary-panel .lines { font: 600 11px ui-monospace, Menlo, monospace; white-space: nowrap; }
  #summary-panel .lines-added { color: var(--added); }
  #summary-panel .lines-removed { color: var(--removed); }
  #summary-panel .added { border-color: var(--added); background: var(--added-bg); }
  #summary-panel .removed { border-color: var(--removed); background: var(--removed-bg); }
  #summary-panel .modified { border-color: var(--modified); background: var(--modified-bg); }
  #summary-panel .badge.added { background: var(--added); }
  #summary-panel .badge.removed { background: var(--removed); }
  #summary-panel .badge.modified { background: var(--modified); }
  #summary-panel .badge.affected { background: var(--affected); }
  #summary-panel .badge.unchanged { background: var(--unchanged); }
  #summary-panel pre {
    margin: 0; padding: 6px 8px; max-height: 220px; overflow: auto; border-radius: 4px;
    background: rgb(255 255 255 / 0.75); font: 12px/1.5 ui-monospace, Menlo, monospace;
    white-space: pre-wrap; word-break: break-word;
  }
  #summary-panel .compare { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  #summary-panel .compare h4 { margin: 0 0 -4px; font-size: 11px; font-weight: 600; color: #666; }
  #summary-panel details.interface { grid-column: 1 / -1; margin-top: 6px; }
  #summary-panel details.interface-group { grid-column: 1 / -1; margin-top: 6px; }
  #summary-panel .chip {
    display: inline-block; list-style: none; padding: 1px 10px; border: 1px solid #bbb; border-radius: 999px;
    background: #f3f3f3; color: #444; font-size: 11px; cursor: pointer; user-select: none;
  }
  #summary-panel .chip::-webkit-details-marker { display: none; }
  #summary-panel .chip::before { content: "▸ "; }
  #summary-panel details[open] > .chip::before { content: "▾ "; }
  #summary-panel details.interface-group > details.interface { margin-left: 4px; }
  #summary-panel details.interface summary {
    cursor: pointer; font: 12px/1.6 ui-monospace, Menlo, monospace; color: #444;
  }
  #summary-panel details.interface .changed {
    margin-left: 8px; font: 600 10px/1 -apple-system, sans-serif; text-transform: uppercase; color: var(--modified);
  }
  #summary-panel details.interface > pre,
  #summary-panel details.interface > .compare { margin-top: 4px; }
  #summary-panel pre.missing { color: #999; font-style: italic; }
  #summary-panel .before mark { background: #f8c4c4; }
  #summary-panel .after mark { background: #bfe5c2; }
  #summary-panel .members { margin-top: 4px; padding-left: 8px; }
  @media (max-width: 640px) { #summary-panel .compare { grid-template-columns: 1fr; } }
  #summary-panel .section-file { margin-top: 6px; border: 1px solid #ddd; border-radius: 6px; padding: 6px 10px; }
  #summary-panel .section-file > summary { cursor: pointer; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; list-style: none; }
  #summary-panel .section-file > summary::-webkit-details-marker { display: none; }
  #summary-panel .section-file > summary::before { content: "▸"; color: #666; }
  #summary-panel .section-file[open] > summary::before { content: "▾"; }
  /* While any file is expanded, the collapsed ones are greyed out so the expanded ones stand out. */
  #summary-panel .section-file { transition: opacity 0.15s, filter 0.15s; }
  #summary-panel .content.has-open .section-file:not([open]) { opacity: 0.45; filter: grayscale(1); }
  #summary-panel .content.has-open .section-file:not([open]):hover { opacity: 1; filter: none; }
  #summary-panel .section-file[open] { border-color: #999; box-shadow: 0 1px 6px rgb(0 0 0 / 0.1); }
  #summary-panel .section-file code { font-weight: 600; word-break: break-all; }
  #summary-panel .finding-summary { color: #555; }
  #summary-panel .finding-body { margin-top: 8px; display: grid; gap: 8px; }
  #summary-panel .badge.info { background: #1565c0; }
  #summary-panel .badge.warn { background: var(--modified); }
  #summary-panel .badge.danger { background: var(--removed); }
  #summary-panel .error { color: var(--removed); }
  #summary-panel table.block { border-collapse: collapse; width: 100%; font-size: 12px; }
  #summary-panel table.block th, #summary-panel table.block td { text-align: left; padding: 3px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
  #summary-panel table.block td { font-family: ui-monospace, Menlo, monospace; word-break: break-word; }
  #summary-panel ul.block { margin: 0; padding-left: 18px; }
  #summary-panel .block-text { margin: 0; }
  .node { cursor: pointer; }
  .node.file-hover path, .node.file-hover polygon, .node.file-hover ellipse {
    stroke: fuchsia; stroke-width: 4; filter: drop-shadow(0 0 5px fuchsia);
  }`;

// Adds the panel to an HTML page containing the report's SVG.
export function addSummaryPanel(html: string): string {
  if (!html.includes("</body>")) throw new Error("expected an HTML page with a </body>");
  const panel = `${MARKUP}\n<style>${STYLE}\n</style>\n<script>(${panelScript.toString()})();</script>\n`;
  return html.replace("</body>", () => `${panel}</body>`);
}

// Runs in the browser, embedded by its source: it must not refer to anything
// outside itself except types.
function panelScript(): void {
  const DETAIL_LABEL: Record<ChangeDetail, string> = {
    body: "body changed",
    signature: "signature changed",
    "inferred type": "inferred type changed",
  };
  const NO_CHANGES: Partial<Record<ModuleStatus, string>> = {
    affected: "No changes in this file. It's affected because it imports a changed file, directly or indirectly.",
    unchanged: "No changes in this file.",
  };
  const panel = document.getElementById("summary-panel")!;
  const content = panel.querySelector<HTMLElement>(".content")!;
  const scroller = panel.querySelector<HTMLElement>(".scroller")!;
  const bar = document.getElementById("sections-bar");
  // Shows or hides the panel, making room for it at the bottom of the page.
  // The diagram's zoom and position are left as they are: the panel covers
  // the bottom of the window, and the extra room lets the page scroll past it.
  function setOpen(open: boolean): void {
    if (panel.hidden === !open) return;
    panel.hidden = !open;
    document.body.classList.toggle("panel-open", open);
  }
  const summaries = readEmbedded<Record<string, Summary>>("depgraphsummaries:", {});
  const sections = readEmbedded<Section[]>("depgraphsections:", []);

  function readEmbedded<T>(marker: string, fallback: T): T {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
    while (walker.nextNode()) {
      const start = (walker.currentNode as Comment).data.indexOf(marker);
      if (start < 0) continue;
      const match = /^[A-Za-z0-9+\/=]+/.exec((walker.currentNode as Comment).data.slice(start + marker.length));
      if (match) {
        const bytes = Uint8Array.from(atob(match[0]), (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
      }
    }
    return fallback;
  }

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // Wraps the part where before and after differ (between their common
  // prefix and suffix) in <mark>, so changes deep inside long types stand out.
  function highlighted(className: string, text: string, other: string): HTMLPreElement {
    let start = 0;
    while (start < text.length && start < other.length && text[start] === other[start]) start++;
    let end = 0;
    while (end < text.length - start && end < other.length - start &&
           text[text.length - 1 - end] === other[other.length - 1 - end]) end++;
    const pre = el("pre", className);
    pre.append(text.slice(0, start));
    if (start < text.length - end) pre.append(el("mark", "", text.slice(start, text.length - end)));
    pre.append(text.slice(text.length - end));
    return pre;
  }

  // Appends a before/after row to a comparison grid, with the differing
  // part highlighted; a side that's missing (an interface that only exists
  // in one version) gets a placeholder.
  function compareRow(grid: HTMLElement, before: string | undefined, after: string | undefined): void {
    const left = before === undefined ? el("pre", "missing", "(not in this version)") : highlighted("before", before, after ?? "");
    const right = after === undefined ? el("pre", "missing", "(not in this version)") : highlighted("after", after, before ?? "");
    grid.append(left, right);
    if (before !== undefined && after !== undefined) syncScroll(left, right);
  }

  // A collapsible block for an interface, open when it changed.
  function interfaceBlock(name: string, changed: boolean): HTMLDetailsElement {
    const block = el("details", "interface");
    block.open = changed;
    const summary = el("summary");
    summary.append("interface ", el("span", "name", name));
    if (changed) summary.append(el("span", "changed", "changed"));
    block.append(summary);
    return block;
  }

  // A chip ("3 unchanged interfaces") that reveals the given collapsed
  // interface blocks when clicked.
  function interfaceGroup(blocks: HTMLElement[], adjective: string): HTMLDetailsElement {
    const group = el("details", "interface-group");
    const noun = blocks.length === 1 ? "interface" : "interfaces";
    group.append(el("summary", "chip", `${blocks.length} ${adjective ? `${adjective} ` : ""}${noun}`), ...blocks);
    return group;
  }

  // The interfaces of both versions as [name, before, after], paired by
  // name: the after version's order first, then those only in the before
  // version.
  function pairInterfaces(before: ExtractedInterface[], after: ExtractedInterface[]): [string, string | undefined, string | undefined][] {
    const beforeMap = new Map(before.map((i) => [i.name, i.text]));
    const afterMap = new Map(after.map((i) => [i.name, i.text]));
    const names = [...afterMap.keys(), ...[...beforeMap.keys()].filter((name) => !afterMap.has(name))];
    return names.map((name) => [name, beforeMap.get(name), afterMap.get(name)]);
  }

  // Keeps the before/after blocks scrolled to the same position. The value
  // each one was last set to is remembered so its own scroll event, fired in
  // response, isn't echoed back (which would undo scrolling past the end of
  // the shorter block).
  const syncedTop = new WeakMap<Element, number>();
  function syncScroll(a: HTMLElement, b: HTMLElement): void {
    for (const [source, target] of [[a, b], [b, a]]) {
      source.addEventListener("scroll", () => {
        if (source.scrollTop === syncedTop.get(source)) return;
        target.scrollTop = source.scrollTop;
        syncedTop.set(target, target.scrollTop);
      });
    }
  }

  function card(change: Change): HTMLElement {
    const section = el("section", `card ${change.change}`);
    const head = el("div", "card-head");
    head.append(
      el("span", "kind", change.kind),
      el("span", "name", change.name),
      el("span", `badge ${change.change}`, change.detail ? DETAIL_LABEL[change.detail] : change.change),
    );
    const lines = el("span", "lines");
    lines.title = `${change.lines.added} lines added, ${change.lines.removed} lines removed`;
    lines.append(el("span", "lines-added", `+${change.lines.added}`), " ", el("span", "lines-removed", `−${change.lines.removed}`));
    head.append(lines);
    section.append(head);
    if (change.detail === "signature" || change.detail === "inferred type") {
      const compare = el("div", "compare");
      compare.append(el("h4", "", "Before"), el("h4", "", "After"));
      compareRow(compare, change.before!.display, change.after!.display);
      const unchanged: HTMLElement[] = [];
      for (const [name, before, after] of pairInterfaces(change.before!.interfaces, change.after!.interfaces)) {
        const changed = before !== after;
        const block = interfaceBlock(name, changed);
        const rows = el("div", "compare");
        compareRow(rows, before, after);
        block.append(rows);
        if (changed) compare.append(block);
        else unchanged.push(block);
      }
      if (unchanged.length) compare.append(interfaceGroup(unchanged, "unchanged"));
      section.append(compare);
    } else {
      const version = (change.after ?? change.before)!;
      section.append(el("pre", "", version.display));
      const blocks = version.interfaces.map((i) => {
        const block = interfaceBlock(i.name, false);
        block.append(el("pre", "", i.text));
        return block;
      });
      if (blocks.length) section.append(interfaceGroup(blocks, ""));
    }
    if (change.members.length) {
      const members = el("div", "members");
      members.append(...change.members.map(card));
      section.append(members);
    }
    return section;
  }

  // A nested list of the import chains from a module to changed modules; each
  // module opens its own summary when clicked.
  function causeTree(causes: Cause[]): HTMLUListElement {
    const list = el("ul", "causes");
    for (const cause of causes) {
      const item = el("li");
      const row = el("div", "cause");
      const link = el("button", "module", cause.module);
      link.type = "button";
      link.dataset.module = cause.module;
      row.append(el("span", `dot ${cause.status}`), link, el("span", "cause-status", cause.status));
      if (cause.typeOnly) row.append(el("span", "tag", "types only"));
      if (cause.importChange) row.append(el("span", `tag import-${cause.importChange}`, cause.importChange === "added" ? "new import" : "removed import"));
      if (cause.repeated) row.append(el("span", "tag", "expanded elsewhere"));
      item.append(row);
      if (cause.children?.length) item.append(causeTree(cause.children));
      list.append(item);
    }
    return list;
  }

  function render(summary: Summary): void {
    content.replaceChildren();
    const header = el("header");
    const noChanges = NO_CHANGES[summary.status];
    const badge = summary.status === "added" || summary.status === "removed" || noChanges ? summary.status : "modified";
    header.append(el("code", "", summary.file), el("span", `badge ${badge}`, summary.status));
    content.append(header);
    if (summary.notes.length) {
      const notes = el("div", "notes");
      notes.append(...summary.notes.map((note) => el("span", "note", note)));
      content.append(notes);
    }
    if (noChanges) {
      content.append(el("p", "empty", noChanges));
    } else if (!summary.changes.length && !summary.notes.length) {
      content.append(el("p", "empty", "No declaration details for this file type."));
    }
    content.append(...summary.changes.map(card));
    if (summary.causes) {
      const title = summary.status === "affected" ? "Imports leading to changed files" : "Imports leading to other changed files";
      content.append(el("h4", "causes-title", title), causeTree(summary.causes));
    }
    setOpen(true);
    scroller.scrollTop = 0;
    // Scroll long before/after blocks to where they differ; the after block
    // follows via syncScroll.
    content.querySelectorAll<HTMLElement>("pre.before mark").forEach((mark) => {
      const pre = mark.parentElement!;
      pre.scrollTop = Math.max(0, mark.offsetTop - pre.offsetTop - 24);
    });
  }

  // The generic blocks of a plugin's finding.
  function renderBlock(block: Block): HTMLElement {
    switch (block.type) {
      case "text":
        return el("p", "block-text", block.text);
      case "code":
        return el("pre", "", block.text);
      case "keyValue": {
        const table = el("table", "block");
        for (const { key, value } of block.items) {
          const row = el("tr");
          row.append(el("th", "", key), el("td", "", value));
          table.append(row);
        }
        return table;
      }
      case "list": {
        const list = el("ul", "block");
        for (const item of block.items) list.append(el("li", "", item));
        return list;
      }
      case "table": {
        const table = el("table", "block");
        const head = el("tr");
        head.append(...block.columns.map((column) => el("th", "", column)));
        table.append(head);
        for (const cells of block.rows) {
          const row = el("tr");
          row.append(...cells.map((cell) => el("td", "", cell)));
          table.append(row);
        }
        return table;
      }
      case "compare": {
        const grid = el("div", "compare");
        grid.append(el("h4", "", "Before"), el("h4", "", "After"));
        compareRow(grid, block.before, block.after);
        return grid;
      }
      case "collapsible": {
        const details = el("details", "interface");
        details.open = !!block.open;
        details.append(el("summary", "", block.title), ...block.blocks.map(renderBlock));
        return details;
      }
    }
  }

  // Highlights a file's module in the diagram while its row is hovered or
  // focused, as if the module itself were hovered: dependency-cruiser marks
  // the module and the edges touching it with its "current" class, and the
  // module also gets a stronger outline of its own (which also shows while
  // another module is pinned). Scrolls to it if it's off screen. Files that
  // aren't modules in the graph (a migration, package.json) have nothing to
  // highlight.
  let graphIndex: { nodes: Map<string, Element>; edges: Map<string, Element[]> } | undefined;
  let hoveredNode: Element | undefined;
  let marked: Element[] = [];
  function highlightNode(file?: string): void {
    hoveredNode?.classList.remove("file-hover");
    hoveredNode = undefined;
    // Only what this added, so a pinned highlight is left alone.
    marked.forEach((element) => element.classList.remove("current"));
    marked = [];
    if (!file) return;
    if (!graphIndex) {
      const nodes = new Map([...document.querySelectorAll(".node")].map((node) => [node.querySelector("title")?.textContent?.trim() ?? "", node]));
      const edges = new Map<string, Element[]>();
      for (const edge of document.querySelectorAll(".edge")) {
        for (const module of (edge.querySelector("title")?.textContent ?? "").split(/\s*->\s*/)) {
          edges.set(module, [...(edges.get(module) ?? []), edge]);
        }
      }
      graphIndex = { nodes, edges };
    }
    const node = graphIndex.nodes.get(file);
    if (!node) return;
    hoveredNode = node;
    node.classList.add("file-hover");
    for (const element of [node, ...(graphIndex.edges.get(file) ?? [])]) {
      if (element.classList.contains("current")) continue;
      element.classList.add("current");
      marked.push(element);
    }
    const box = node.getBoundingClientRect();
    const visibleBottom = window.innerHeight - (panel.hidden ? 0 : panel.offsetHeight);
    if (box.bottom < 0 || box.top > visibleBottom || box.right < 0 || box.left > window.innerWidth) {
      node.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    }
  }

  // A section's files, each opening to the details its plugin reported.
  function renderSection(section: Section): void {
    highlightNode();
    content.replaceChildren();
    content.classList.remove("has-open");
    const header = el("header");
    header.append(el("code", "", section.label));
    content.append(header);
    if (section.error) content.append(el("p", "error", `The plugin failed: ${section.error}`));
    if (!section.files.length && !section.error) content.append(el("p", "empty", "Nothing found."));
    for (const { file, status, finding } of section.files) {
      const item = el("details", "section-file");
      const summary = el("summary");
      summary.append(el("code", "", file), el("span", `badge ${status}`, status));
      if (finding.badge) summary.append(el("span", `badge ${finding.badge.tone ?? "info"}`, finding.badge.text));
      summary.append(el("span", "finding-summary", finding.summary));
      const body = el("div", "finding-body");
      body.append(...finding.details.map(renderBlock));
      item.append(summary, body);
      item.addEventListener("toggle", () => content.classList.toggle("has-open", !!content.querySelector(".section-file[open]")));
      item.addEventListener("mouseenter", () => highlightNode(file));
      item.addEventListener("mouseleave", () => highlightNode());
      summary.addEventListener("focus", () => highlightNode(file));
      summary.addEventListener("blur", () => highlightNode());
      content.append(item);
    }
    setOpen(true);
    scroller.scrollTop = 0;
  }

  if (bar) {
    // Most matches first (failed plugins, which need attention, before all),
    // with plugins that found nothing greyed out.
    const rank = (section: Section) => (section.error ? Infinity : section.files.length);
    for (const section of [...sections].sort((a, b) => rank(b) - rank(a))) {
      const item = el("li");
      const button = el("button", section.files.length || section.error ? "" : "none", section.label);
      button.type = "button";
      button.append(el("span", "count", section.error ? "!" : String(section.files.length)));
      button.addEventListener("click", () => renderSection(section));
      item.append(button);
      bar.append(item);
    }
    bar.parentElement!.hidden = sections.length === 0;
  }

  function hide(): void {
    highlightNode();
    setOpen(false);
  }
  panel.querySelector(".close")!.addEventListener("click", hide);

  // Resizes the panel by dragging its top edge (or with the arrow keys), like
  // browser dev tools. The size is kept in a variable the panel's height and
  // the page's bottom padding both use; the diagram itself doesn't move.
  const handle = panel.querySelector<HTMLElement>(".resize-handle")!;
  const MIN_HEIGHT = 80;
  function resizeTo(height: number): void {
    const size = Math.round(Math.min(Math.max(height, MIN_HEIGHT), window.innerHeight * 0.8));
    document.body.style.setProperty("--panel-size", `${size}px`);
  }
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const startHeight = panel.getBoundingClientRect().height;
    const move = (e: PointerEvent) => resizeTo(startHeight + startY - e.clientY);
    const stop = () => {
      document.body.classList.remove("resizing-panel");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    document.body.classList.add("resizing-panel");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  });
  handle.addEventListener("dblclick", () => {
    document.body.style.removeProperty("--panel-size");
  });
  handle.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    resizeTo(panel.getBoundingClientRect().height + (event.key === "ArrowUp" ? 24 : -24));
  });
  // dependency-cruiser clears its highlight on every mouseover that isn't on
  // a module or edge, which would undo the one made by hovering a file here.
  panel.addEventListener("mouseover", (event) => event.stopPropagation());
  panel.addEventListener("click", (event) => {
    const link = (event.target as Element).closest<HTMLElement>(".module[data-module]");
    const summary = link && summaries[link.dataset.module!];
    if (summary) render(summary);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element) || panel.contains(target) || target.closest("#sidebar")) return;
    const title = target.closest(".node")?.querySelector("title");
    const summary = title && summaries[title.textContent ?? ""];
    if (summary) render(summary);
  });
}
