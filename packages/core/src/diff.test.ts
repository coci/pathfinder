import { describe, expect, it } from "vitest";
import { carryForwardSummaries, diffFlows, diffGraphs } from "./diff.js";
import type { CandidateFlow } from "./flow-tracer.js";
import type { Flow, Flows, Graph, GraphNode } from "./types.js";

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

describe("diffGraphs", () => {
  it("treats every node as added when there is no previous graph", () => {
    const next = graph([node({ id: "a" }), node({ id: "b" })]);
    const diff = diffGraphs(undefined, next);
    expect(diff).toEqual({ changedNodeIds: [], addedNodeIds: ["a", "b"], removedNodeIds: [] });
  });

  it("classifies a node with a different sourceHash as changed", () => {
    const previous = graph([node({ id: "a", sourceHash: "old" })]);
    const next = graph([node({ id: "a", sourceHash: "new" })]);
    const diff = diffGraphs(previous, next);
    expect(diff).toEqual({ changedNodeIds: ["a"], addedNodeIds: [], removedNodeIds: [] });
  });

  it("classifies a node with the same sourceHash as neither changed nor added", () => {
    const previous = graph([node({ id: "a", sourceHash: "same" })]);
    const next = graph([node({ id: "a", sourceHash: "same" })]);
    const diff = diffGraphs(previous, next);
    expect(diff).toEqual({ changedNodeIds: [], addedNodeIds: [], removedNodeIds: [] });
  });

  it("classifies a node only in the next graph as added", () => {
    const previous = graph([node({ id: "a" })]);
    const next = graph([node({ id: "a" }), node({ id: "b" })]);
    const diff = diffGraphs(previous, next);
    expect(diff.addedNodeIds).toEqual(["b"]);
  });

  it("classifies a node only in the previous graph as removed", () => {
    const previous = graph([node({ id: "a" }), node({ id: "b" })]);
    const next = graph([node({ id: "a" })]);
    const diff = diffGraphs(previous, next);
    expect(diff.removedNodeIds).toEqual(["b"]);
  });
});

describe("carryForwardSummaries", () => {
  it("carries forward the previous summary for an unchanged node", () => {
    const previous = graph([node({ id: "a", sourceHash: "same", summary: "Old summary." })]);
    const next = graph([node({ id: "a", sourceHash: "same" })]);
    const diff = diffGraphs(previous, next);
    const result = carryForwardSummaries(previous, next, diff);
    expect(result.nodes[0].summary).toBe("Old summary.");
  });

  it("does not carry forward a summary for a changed node", () => {
    const previous = graph([node({ id: "a", sourceHash: "old", summary: "Old summary." })]);
    const next = graph([node({ id: "a", sourceHash: "new" })]);
    const diff = diffGraphs(previous, next);
    const result = carryForwardSummaries(previous, next, diff);
    expect(result.nodes[0].summary).toBeUndefined();
  });

  it("does not carry forward a summary for a newly-added node", () => {
    const next = graph([node({ id: "a" })]);
    const diff = diffGraphs(undefined, next);
    const result = carryForwardSummaries(undefined, next, diff);
    expect(result.nodes[0].summary).toBeUndefined();
  });
});

describe("diffFlows", () => {
  const emptyGraphDiff = { changedNodeIds: [], addedNodeIds: [], removedNodeIds: [] };

  function flow(partial: Partial<Flow> & Pick<Flow, "steps">): Flow {
    return { id: "flow-x", name: "X", description: "desc", entryPoint: partial.steps[0].nodeId, ...partial };
  }

  function flows(list: Flow[]): Flows {
    return { version: "1.0", flows: list };
  }

  it("classifies a brand-new candidate as regenerate when there are no previous flows", () => {
    const candidate: CandidateFlow = { entryPoint: "a", steps: ["a", "b"] };
    const result = diffFlows(undefined, [candidate], emptyGraphDiff);
    expect(result).toEqual([{ candidate, status: "regenerate" }]);
  });

  it("classifies a matching candidate with no touched nodes as unchanged", () => {
    const candidate: CandidateFlow = { entryPoint: "a", steps: ["a", "b"] };
    const previous = flow({ steps: [{ nodeId: "a", order: 1 }, { nodeId: "b", order: 2 }] });
    const result = diffFlows(flows([previous]), [candidate], emptyGraphDiff);
    expect(result).toEqual([{ candidate, status: "unchanged", previousFlow: previous }]);
  });

  it("classifies a matching candidate touching a changed node as needs-review", () => {
    const candidate: CandidateFlow = { entryPoint: "a", steps: ["a", "b"] };
    const previous = flow({ steps: [{ nodeId: "a", order: 1 }, { nodeId: "b", order: 2 }] });
    const graphDiff = { changedNodeIds: ["b"], addedNodeIds: [], removedNodeIds: [] };
    const result = diffFlows(flows([previous]), [candidate], graphDiff);
    expect(result).toEqual([{ candidate, status: "needs-review", previousFlow: previous }]);
  });

  it("classifies a candidate with no structurally-matching previous flow as regenerate", () => {
    const candidate: CandidateFlow = { entryPoint: "a", steps: ["a", "b", "c"] };
    const previous = flow({ steps: [{ nodeId: "a", order: 1 }, { nodeId: "b", order: 2 }] });
    const result = diffFlows(flows([previous]), [candidate], emptyGraphDiff);
    expect(result).toEqual([{ candidate, status: "regenerate" }]);
  });
});
