import { describe, expect, it } from "vitest";
import { traceFlows } from "./flow-tracer.js";
import type { Graph, GraphNode } from "./types.js";

function node(partial: Partial<GraphNode> & Pick<GraphNode, "id">): GraphNode {
  return {
    kind: "function",
    name: partial.id.split("#").pop()!,
    filePath: partial.id.split("#")[0]!,
    calls: [],
    calledBy: [],
    sourceHash: "hash",
    ...partial,
  };
}

function graph(nodes: GraphNode[]): Graph {
  return { version: "1.0", generatedAt: "2026-08-25T00:00:00Z", nodes, edges: [] };
}

describe("traceFlows", () => {
  it("traces a single linear chain to its leaf", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["b"] }),
      node({ id: "b", calls: ["c"] }),
      node({ id: "c", calls: [] }),
    ]);
    const flows = traceFlows(g);
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a", "b", "c"] }]);
  });

  it("produces one candidate flow per branch when a node calls multiple functions", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["b", "c"] }),
      node({ id: "b", calls: [] }),
      node({ id: "c", calls: [] }),
    ]);
    const flows = traceFlows(g);
    expect(flows).toEqual([
      { entryPoint: "a", steps: ["a", "b"] },
      { entryPoint: "a", steps: ["a", "c"] },
    ]);
  });

  it("terminates a path instead of looping forever on direct recursion", () => {
    const g = graph([node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["a"] })]);
    const flows = traceFlows(g);
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a"] }]);
  });

  it("terminates a path instead of looping forever on mutual recursion", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["b"] }),
      node({ id: "b", calls: ["a"] }),
    ]);
    const flows = traceFlows(g);
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a", "b"] }]);
  });

  it("stops at an entry point with no outgoing calls", () => {
    const g = graph([node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: [] })]);
    const flows = traceFlows(g);
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a"] }]);
  });

  it("traces from every flagged entry point independently", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["shared"] }),
      node({ id: "b", isEntryPoint: true, entryPointKind: "http-route", calls: ["shared"] }),
      node({ id: "shared", calls: [] }),
    ]);
    const flows = traceFlows(g);
    expect(flows).toEqual([
      { entryPoint: "a", steps: ["a", "shared"] },
      { entryPoint: "b", steps: ["b", "shared"] },
    ]);
  });

  it("ignores call IDs that don't resolve to a real node", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["missing", "b"] }),
      node({ id: "b", calls: [] }),
    ]);
    const flows = traceFlows(g);
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a", "b"] }]);
  });

  it("returns no candidates when the graph has no entry points", () => {
    const g = graph([node({ id: "a", calls: ["b"] }), node({ id: "b", calls: [] })]);
    expect(traceFlows(g)).toEqual([]);
  });

  it("respects a custom maxDepth as a safety cap on non-cyclic chains", () => {
    const g = graph([
      node({ id: "a", isEntryPoint: true, entryPointKind: "cli-main", calls: ["b"] }),
      node({ id: "b", calls: ["c"] }),
      node({ id: "c", calls: [] }),
    ]);
    const flows = traceFlows(g, { maxDepth: 2 });
    expect(flows).toEqual([{ entryPoint: "a", steps: ["a", "b"] }]);
  });
});
