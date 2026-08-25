import { describe, expect, it } from "vitest";
import { applyNodeSummaries, buildFlows } from "./flows.js";
import type { CandidateFlow } from "./flow-tracer.js";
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

describe("applyNodeSummaries", () => {
  it("sets summary on matching nodes", () => {
    const g = graph([node({ id: "a" }), node({ id: "b" })]);
    const result = applyNodeSummaries(g, [
      { nodeId: "a", summary: "Does A things." },
      { nodeId: "b", summary: "Does B things." },
    ]);
    expect(result.nodes.find((n) => n.id === "a")?.summary).toBe("Does A things.");
    expect(result.nodes.find((n) => n.id === "b")?.summary).toBe("Does B things.");
  });

  it("ignores summaries for unknown node ids", () => {
    const g = graph([node({ id: "a" })]);
    const result = applyNodeSummaries(g, [{ nodeId: "missing", summary: "nope" }]);
    expect(result.nodes[0].summary).toBeUndefined();
  });
});

describe("buildFlows", () => {
  const candidate: CandidateFlow = { entryPoint: "a", steps: ["a", "b", "c"] };

  it("builds a Flow from a kept judgment with a slugified id", () => {
    const flows = buildFlows([
      { candidate, keep: true, name: "User Login", description: "Handles login." },
    ]);
    expect(flows.flows).toEqual([
      {
        id: "flow-user-login",
        name: "User Login",
        description: "Handles login.",
        entryPoint: "a",
        steps: [
          { nodeId: "a", order: 1 },
          { nodeId: "b", order: 2 },
          { nodeId: "c", order: 3 },
        ],
      },
    ]);
  });

  it("discards candidates judged not worth keeping", () => {
    const flows = buildFlows([{ candidate, keep: false }]);
    expect(flows.flows).toEqual([]);
  });

  it("dedups colliding slugs by appending a numeric suffix", () => {
    const flows = buildFlows([
      { candidate, keep: true, name: "Checkout!", description: "First." },
      { candidate, keep: true, name: "Checkout", description: "Second." },
    ]);
    expect(flows.flows.map((f) => f.id)).toEqual(["flow-checkout", "flow-checkout-2"]);
  });

  it("throws if a kept judgment is missing name or description", () => {
    expect(() => buildFlows([{ candidate, keep: true }])).toThrow();
  });
});
