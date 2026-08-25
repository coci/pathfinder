import type { CandidateFlow } from "./flow-tracer.js";
import type { Flow, Flows, Graph } from "./types.js";

// SPEC.md §6 milestone 6 ("Incremental updates") + §4.5: diffing the freshly-built
// graph/candidate-flows against the previous run's committed .pf/graph.json and
// .pf/flows.json, so only what actually needs LLM attention gets sent to
// step-describer/flow-tracer. Purely deterministic (SPEC.md §4.2) — comparing
// sourceHash/step-sequence strings, no judgment calls.

export interface GraphDiff {
  changedNodeIds: string[]; // present in both graphs, sourceHash differs
  addedNodeIds: string[]; // present only in the new graph
  removedNodeIds: string[]; // present only in the previous graph
}

// Compares two graphs by sourceHash per node id. `previous` is undefined on a first-ever
// run (no prior .pf/graph.json) — every node counts as added in that case, matching
// "describe everything" behavior from before this milestone existed.
export function diffGraphs(previous: Graph | undefined, next: Graph): GraphDiff {
  const previousById = new Map((previous?.nodes ?? []).map((n) => [n.id, n]));
  const nextById = new Map(next.nodes.map((n) => [n.id, n]));

  const changedNodeIds: string[] = [];
  const addedNodeIds: string[] = [];
  for (const node of next.nodes) {
    const previousNode = previousById.get(node.id);
    if (!previousNode) addedNodeIds.push(node.id);
    else if (previousNode.sourceHash !== node.sourceHash) changedNodeIds.push(node.id);
  }

  const removedNodeIds = [...previousById.keys()].filter((id) => !nextById.has(id));

  return { changedNodeIds, addedNodeIds, removedNodeIds };
}

// Carries forward a node's previous .summary when it's unchanged (not in changed/added),
// so step-describer only needs to be given the nodes actually missing a fresh summary.
// Nodes with no previous summary at all (first run, or a node that was previously
// skipped) are treated as needing description regardless of hash status.
export function carryForwardSummaries(previous: Graph | undefined, next: Graph, diff: GraphDiff): Graph {
  const previousById = new Map((previous?.nodes ?? []).map((n) => [n.id, n]));
  const dirty = new Set([...diff.changedNodeIds, ...diff.addedNodeIds]);

  for (const node of next.nodes) {
    if (dirty.has(node.id)) continue;
    const previousSummary = previousById.get(node.id)?.summary;
    if (previousSummary) node.summary = previousSummary;
  }

  return next;
}

export type FlowDiffStatus = "unchanged" | "needs-review" | "regenerate";

export interface FlowDiffEntry {
  candidate: CandidateFlow;
  status: FlowDiffStatus;
  // The previously-kept Flow this candidate matches by identical step sequence, when
  // one exists — carried forward as-is for "unchanged", reused for name/id (description
  // may be refreshed) for "needs-review". Absent for "regenerate" (new candidate, or its
  // step sequence no longer matches any previous flow).
  previousFlow?: Flow;
}

// Classifies each fresh candidate flow against the previous run's flows.json (SPEC.md
// §4.5): a candidate whose step sequence exactly matches a previously-kept flow and
// touches no changed/added/removed node is "unchanged" (skip flow-tracer entirely); one
// that matches structurally but touches a changed node is "needs-review" (flow-tracer
// should only reconsider wording, not necessarily discard/rename); anything with no
// exact structural match — a brand-new candidate, or one whose step sequence differs
// from every previous flow sharing its entry point — is "regenerate" (full judgment,
// same as a first-ever run).
export function diffFlows(previousFlows: Flows | undefined, candidates: CandidateFlow[], graphDiff: GraphDiff): FlowDiffEntry[] {
  const touchedNodeIds = new Set([...graphDiff.changedNodeIds, ...graphDiff.addedNodeIds, ...graphDiff.removedNodeIds]);

  const previousByStepKey = new Map<string, Flow>();
  for (const flow of previousFlows?.flows ?? []) {
    previousByStepKey.set(flow.steps.map((s) => s.nodeId).join(">"), flow);
  }

  return candidates.map((candidate) => {
    const stepKey = candidate.steps.join(">");
    const previousFlow = previousByStepKey.get(stepKey);

    if (!previousFlow) return { candidate, status: "regenerate" };

    const touched = candidate.steps.some((nodeId) => touchedNodeIds.has(nodeId));
    return { candidate, status: touched ? "needs-review" : "unchanged", previousFlow };
  });
}
