import { describe, expect, it } from "vitest";
import { diffGraphs } from "../src/graph-diff.js";
import type { DependencyGraph } from "../src/types.js";

// Builds a graph from "from -> to" lines; "from -> to (types)" is type-only.
function graph(...edges: string[]): DependencyGraph {
  const result: DependencyGraph = new Map();
  for (const edge of edges) {
    const [from, rest] = edge.split(" -> ");
    if (!result.has(from)) result.set(from, new Map());
    if (!rest) continue;
    const [to, types] = rest.split(" ");
    if (!result.has(to)) result.set(to, new Map());
    result.get(from)!.set(to, types === "(types)");
  }
  return result;
}

describe("diffGraphs", () => {
  it("marks transitive dependents of changed modules as affected", () => {
    const g = graph("app -> page", "page -> api", "api -> db", "other -> db", "lonely");
    const { status } = diffGraphs(g, g, new Map([["api", "modified"]]));
    expect(Object.fromEntries(status)).toEqual({
      app: "affected",
      page: "affected",
      api: "modified",
      db: "unchanged",
      other: "unchanged",
      lonely: "unchanged",
    });
  });

  it("classifies edges and keeps whether they're type-only", () => {
    const base = graph("a -> b", "a -> c", "d -> e");
    const head = graph("a -> b", "a -> f (types)", "d -> e", "c");
    const { edges } = diffGraphs(base, head, new Map([["b", "modified"], ["f", "added"]]));
    expect(edges).toEqual(
      expect.arrayContaining([
        { from: "a", to: "b", kind: "impacted", typeOnly: false },
        { from: "a", to: "f", kind: "added", typeOnly: true },
        { from: "a", to: "c", kind: "removed", typeOnly: false },
        { from: "d", to: "e", kind: "unchanged", typeOnly: false },
      ]),
    );
    expect(edges).toHaveLength(4);
  });

  it("treats modules only in the head graph as added", () => {
    const { status } = diffGraphs(graph("a"), graph("a -> b"), new Map());
    expect(status.get("b")).toBe("added");
    expect(status.get("a")).toBe("affected");
  });

  it("builds import chains to changed modules, changed ones first", () => {
    const g = graph("app -> layout", "app -> api (types)", "layout -> api", "layout -> util", "api -> util");
    const { causes } = diffGraphs(g, g, new Map([["api", "modified"], ["util", "modified"]]));
    expect(causes.get("app")).toEqual([
      { module: "api", status: "modified", typeOnly: true },
      {
        module: "layout",
        status: "affected",
        typeOnly: false,
        children: [
          { module: "api", status: "modified", typeOnly: false },
          { module: "util", status: "modified", typeOnly: false },
        ],
      },
    ]);
    // A modified module lists the other changed modules it imports.
    expect(causes.get("api")).toEqual([{ module: "util", status: "modified", typeOnly: false }]);
    expect(causes.has("util")).toBe(true);
    expect(causes.get("util")).toEqual([]);
  });

  it("expands an affected module once, at its shallowest position", () => {
    const g = graph("top -> a", "top -> b", "a -> b", "b -> a", "b -> changed");
    const { causes } = diffGraphs(g, g, new Map([["changed", "modified"]]));
    expect(causes.get("top")).toEqual([
      {
        module: "a",
        status: "affected",
        typeOnly: false,
        children: [{ module: "b", status: "affected", typeOnly: false, repeated: true }],
      },
      {
        module: "b",
        status: "affected",
        typeOnly: false,
        children: [
          { module: "changed", status: "modified", typeOnly: false },
          { module: "a", status: "affected", typeOnly: false, repeated: true },
        ],
      },
    ]);
  });

  it("skips modules already on the chain, so cycles end", () => {
    const g = graph("a -> b", "b -> a", "b -> changed");
    const { causes } = diffGraphs(g, g, new Map([["changed", "modified"]]));
    expect(causes.get("a")).toEqual([
      { module: "b", status: "affected", typeOnly: false, children: [{ module: "changed", status: "modified", typeOnly: false }] },
    ]);
  });

  it("marks imports only in one version", () => {
    const base = graph("a -> old");
    const head = graph("a -> new", "old");
    const { causes } = diffGraphs(base, head, new Map([["old", "modified"], ["new", "added"]]));
    expect(causes.get("a")).toEqual([
      { module: "new", status: "added", typeOnly: false, importChange: "added" },
      { module: "old", status: "modified", typeOnly: false, importChange: "removed" },
    ]);
  });
});
