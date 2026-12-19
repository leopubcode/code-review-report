import type { Cause, DependencyGraph, Edge, FileStatus, ModuleStatus } from "./types.js";

export interface GraphDiff {
  status: Map<string, ModuleStatus>;
  edges: Edge[];
  // For affected and modified modules, the import chains to changed modules.
  causes: Map<string, Cause[]>;
}

export function diffGraphs(baseGraph: DependencyGraph, headGraph: DependencyGraph, changes: Map<string, FileStatus>): GraphDiff {
  const modules = new Set([...baseGraph.keys(), ...headGraph.keys()]);
  const status = new Map<string, ModuleStatus>();
  for (const mod of modules) {
    status.set(mod, changes.get(mod) ?? (baseGraph.has(mod) ? "unchanged" : "added"));
  }

  // Anything that (transitively) imports a changed module is affected.
  const dependents = new Map<string, Set<string>>();
  for (const graph of [baseGraph, headGraph]) {
    for (const [from, deps] of graph) {
      for (const to of deps.keys()) {
        if (!dependents.has(to)) dependents.set(to, new Set());
        dependents.get(to)!.add(from);
      }
    }
  }
  const queue = [...modules].filter((mod) => status.get(mod) !== "unchanged");
  const impacted = new Set(queue);
  while (queue.length > 0) {
    for (const dependent of dependents.get(queue.pop()!) ?? []) {
      if (!impacted.has(dependent)) {
        impacted.add(dependent);
        if (status.get(dependent) === "unchanged") status.set(dependent, "affected");
        queue.push(dependent);
      }
    }
  }

  const edges: Edge[] = [];
  for (const [from, deps] of headGraph) {
    for (const [to, typeOnly] of deps) {
      const kind = !baseGraph.get(from)?.has(to)
        ? "added"
        : impacted.has(from) && impacted.has(to)
          ? "impacted"
          : "unchanged";
      edges.push({ from, to, kind, typeOnly });
    }
  }
  for (const [from, deps] of baseGraph) {
    for (const [to, typeOnly] of deps) {
      if (!headGraph.get(from)?.has(to)) edges.push({ from, to, kind: "removed", typeOnly });
    }
  }

  const causes = new Map<string, Cause[]>();
  for (const [mod, s] of status) {
    if (s === "affected" || s === "modified") causes.set(mod, impactCauses(mod, status, headGraph, baseGraph));
  }

  return { status, edges, causes };
}

// The tree of imports through which a module reaches other changed modules.
// Changed modules end a branch. Each affected module is expanded once, at its
// shallowest position (a whole level is claimed before descending); elsewhere
// it's marked `repeated`. Cycles are skipped.
function impactCauses(
  mod: string,
  status: Map<string, ModuleStatus>,
  headGraph: DependencyGraph,
  baseGraph: DependencyGraph,
  expanded = new Set<string>(),
  path = new Set([mod]),
): Cause[] {
  const deps = new Map<string, boolean>();
  for (const graph of [headGraph, baseGraph]) {
    for (const [dep, typeOnly] of graph.get(mod) ?? []) if (!deps.has(dep)) deps.set(dep, typeOnly);
  }
  const importChange = (dep: string) =>
    !baseGraph.get(mod)?.has(dep) ? "added" : !headGraph.get(mod)?.has(dep) ? "removed" : undefined;
  const causes: Cause[] = [];
  for (const [dep, typeOnly] of [...deps].sort(([a], [b]) => a.localeCompare(b))) {
    const depStatus = status.get(dep);
    if (depStatus === undefined || depStatus === "unchanged" || path.has(dep)) continue;
    const change = importChange(dep);
    const cause: Cause = { module: dep, status: depStatus, typeOnly, ...(change && { importChange: change }) };
    if (depStatus === "affected") {
      if (expanded.has(dep)) cause.repeated = true;
      else expanded.add(dep);
    }
    causes.push(cause);
  }
  for (const cause of causes) {
    if (cause.status === "affected" && !cause.repeated) {
      cause.children = impactCauses(cause.module, status, headGraph, baseGraph, expanded, new Set([...path, cause.module]));
    }
  }
  // Changed modules first: they're the direct reasons.
  return causes.sort((a, b) => Number(a.status === "affected") - Number(b.status === "affected"));
}
