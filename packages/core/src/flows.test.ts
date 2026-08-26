import { describe, expect, it } from "vitest";
import { applyNodeSummaries, buildFlows } from "./flows.js";
import type { CandidateFlow } from "./flow-tracer.js";
import type { Flow, Graph, GraphNode } from "./types.js";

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

  it("includes carried-forward flows untouched when no judgment supersedes them", () => {
    const previous: Flow = {
      id: "flow-old",
      name: "Old Flow",
      description: "Existing.",
      entryPoint: "x",
      steps: [{ nodeId: "x", order: 1 }],
    };
    const flows = buildFlows([], [previous]);
    expect(flows.flows).toEqual([previous]);
  });

  it("lets a judgment supersede a carried-forward flow with the same candidate steps", () => {
    const previous: Flow = {
      id: "flow-user-login",
      name: "User Login",
      description: "Stale description.",
      entryPoint: "a",
      steps: [{ nodeId: "a", order: 1 }, { nodeId: "b", order: 2 }, { nodeId: "c", order: 3 }],
    };
    const flows = buildFlows(
      [{ candidate, keep: true, name: "User Login", description: "Fresh description." }],
      [previous],
    );
    expect(flows.flows).toEqual([
      {
        id: "flow-user-login",
        name: "User Login",
        description: "Fresh description.",
        entryPoint: "a",
        steps: [
          { nodeId: "a", order: 1 },
          { nodeId: "b", order: 2 },
          { nodeId: "c", order: 3 },
        ],
      },
    ]);
  });

  it("drops a carried-forward flow when its candidate is superseded by a discard judgment", () => {
    const previous: Flow = {
      id: "flow-user-login",
      name: "User Login",
      description: "Stale.",
      entryPoint: "a",
      steps: [{ nodeId: "a", order: 1 }, { nodeId: "b", order: 2 }, { nodeId: "c", order: 3 }],
    };
    const flows = buildFlows([{ candidate, keep: false }], [previous]);
    expect(flows.flows).toEqual([]);
  });

  describe("dataAccess", () => {
    it("inlines a step's outgoing reads/writes/deletes edges when a graph is passed", () => {
      const g: Graph = {
        version: "1.0",
        generatedAt: "2026-08-25T00:00:00Z",
        nodes: [],
        edges: [
          { from: "b", to: "prisma/schema.prisma#User", type: "reads" },
          { from: "a", to: "b", type: "calls" },
        ],
      };
      const flows = buildFlows(
        [{ candidate, keep: true, name: "User Login", description: "Handles login." }],
        [],
        g,
      );
      const step = flows.flows[0].steps.find((s) => s.nodeId === "b")!;
      expect(step.dataAccess).toEqual([{ modelId: "prisma/schema.prisma#User", operation: "reads" }]);
    });

    it("leaves dataAccess unset for a step with no reads/writes/deletes edges", () => {
      const g: Graph = { version: "1.0", generatedAt: "2026-08-25T00:00:00Z", nodes: [], edges: [] };
      const flows = buildFlows(
        [{ candidate, keep: true, name: "User Login", description: "Handles login." }],
        [],
        g,
      );
      expect(flows.flows[0].steps.every((s) => s.dataAccess === undefined)).toBe(true);
    });

    it("leaves dataAccess unset entirely when no graph is passed", () => {
      const flows = buildFlows([{ candidate, keep: true, name: "User Login", description: "Handles login." }]);
      expect(flows.flows[0].steps.every((s) => s.dataAccess === undefined)).toBe(true);
    });

    it("includes multiple edges (a node that both reads and writes the same model)", () => {
      const g: Graph = {
        version: "1.0",
        generatedAt: "2026-08-25T00:00:00Z",
        nodes: [],
        edges: [
          { from: "b", to: "prisma/schema.prisma#User", type: "reads" },
          { from: "b", to: "prisma/schema.prisma#User", type: "writes" },
        ],
      };
      const flows = buildFlows(
        [{ candidate, keep: true, name: "User Login", description: "Handles login." }],
        [],
        g,
      );
      const step = flows.flows[0].steps.find((s) => s.nodeId === "b")!;
      expect(step.dataAccess).toEqual([
        { modelId: "prisma/schema.prisma#User", operation: "reads" },
        { modelId: "prisma/schema.prisma#User", operation: "writes" },
      ]);
    });
  });
});
