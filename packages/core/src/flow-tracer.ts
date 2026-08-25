import type { Graph } from "./types.js";

// SPEC.md §6 milestone 4 ("Flow tracing — deterministic half"): walk the call graph
// outward from each entry point to produce candidate step sequences. This is purely
// structural — no judgment about whether a candidate is a *meaningful* flow, no naming,
// no descriptions (SPEC.md §4.2 reserves all of that for the flow-tracer LLM agent in
// milestone 5). A CandidateFlow is deliberately not a Flow: it has no id/name/description,
// only the entry point and the ordered node IDs a graph walk actually produced.
export interface CandidateFlow {
  entryPoint: string;
  steps: string[]; // ordered node IDs, root to leaf
}

export interface TraceFlowsOptions {
  // Safety cap on path length so a pathological graph (e.g. a long non-cyclic chain)
  // can't produce unbounded output. Cycles are already terminated independently below.
  maxDepth?: number;
}

const DEFAULT_MAX_DEPTH = 50;

// DFS from a single entry point, enumerating one candidate path per root-to-leaf
// traversal of the `calls` edges. A path terminates when the current node has no
// outgoing calls, when continuing would revisit a node already on the current path
// (cycle — direct or mutual recursion), or when maxDepth is reached.
function traceFromEntryPoint(graph: Graph, entryPointId: string, maxDepth: number): CandidateFlow[] {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
  const flows: CandidateFlow[] = [];

  const walk = (nodeId: string, path: string[], visited: Set<string>) => {
    const node = nodesById.get(nodeId);
    const nextCalls = (node?.calls ?? []).filter((calleeId) => nodesById.has(calleeId) && !visited.has(calleeId));

    if (nextCalls.length === 0 || path.length >= maxDepth) {
      flows.push({ entryPoint: entryPointId, steps: path });
      return;
    }

    for (const calleeId of nextCalls) {
      walk(calleeId, [...path, calleeId], new Set(visited).add(calleeId));
    }
  };

  walk(entryPointId, [entryPointId], new Set([entryPointId]));
  return flows;
}

// Runs traceFromEntryPoint() over every node flagged isEntryPoint in the graph
// (SPEC.md §6 milestone 3's output) and returns all candidate flows found. Order of
// entry points follows graph.nodes; order of candidates within an entry point follows
// each node's `calls` array.
export function traceFlows(graph: Graph, options: TraceFlowsOptions = {}): CandidateFlow[] {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const entryPoints = graph.nodes.filter((n) => n.isEntryPoint);

  return entryPoints.flatMap((entryPoint) => traceFromEntryPoint(graph, entryPoint.id, maxDepth));
}
