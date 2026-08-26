import type { CandidateFlow } from "./flow-tracer.js";
import type { DataAccess, Flow, Flows, Graph } from "./types.js";

// SPEC.md §6 milestone 5 ("LLM integration"): deterministic merge/write helpers that
// consume LLM-produced judgments and apply them to the graph/flows JSON. Per SPEC.md
// §4.2, "merge/write final JSON" stays deterministic — the judgment *content* (is this
// candidate a real flow, what should it be named, what does this node do) comes from
// the flow-tracer/step-describer agents, but turning that judgment into well-formed
// graph.json/flows.json is plain code, not another LLM call.

// One step-describer verdict for a single node (SPEC.md §4.3).
export interface NodeSummary {
  nodeId: string;
  summary: string;
}

// Sets GraphNode.summary for each described node. Unknown node IDs are ignored rather
// than throwing — referential-integrity enforcement is graph-reviewer's job (milestone 6),
// not this merge step's.
export function applyNodeSummaries(graph: Graph, summaries: NodeSummary[]): Graph {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const { nodeId, summary } of summaries) {
    const node = nodesById.get(nodeId);
    if (node) node.summary = summary;
  }
  return graph;
}

// One flow-tracer verdict for a single candidate (SPEC.md §4.3): keep/discard, and if
// kept, its name and flow-level description. `steps` is carried through unchanged from
// the CandidateFlow the verdict was judged against — the agent doesn't get to alter the
// deterministic step sequence, only decide whether it's worth surfacing and how to
// present it.
export interface FlowJudgment {
  candidate: CandidateFlow;
  keep: boolean;
  name?: string;
  description?: string;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "flow";
}

// Turns a slug into a unique flow id by appending "-2", "-3", ... on collision, so two
// flows named identically (or two names that slugify the same way) both get an id.
function uniqueId(slug: string, used: Set<string>): string {
  let id = `flow-${slug}`;
  let n = 2;
  while (used.has(id)) {
    id = `flow-${slug}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

// SPEC.md §4.4/§6 milestone 9: for a given step node, its dataAccess is every
// reads/writes/deletes edge originating from that node in the graph, inlined directly
// (not a second graph.json lookup) since a node's data access is worth seeing per-step
// and a node can appear in multiple flows.
function dataAccessFor(nodeId: string, graph: Graph): DataAccess[] | undefined {
  const accesses = graph.edges
    .filter((e) => e.from === nodeId && e.type !== "calls")
    .map((e): DataAccess => ({ modelId: e.to, operation: e.type as DataAccess["operation"] }));
  return accesses.length > 0 ? accesses : undefined;
}

// Assembles the final Flows object from flow-tracer's per-candidate judgments,
// discarding candidates judged not worth keeping.
//
// `carryForward` (SPEC.md §6 milestone 6 / §4.5) is the set of previous flows to include
// as-is when no judgment supersedes them — typically candidates diff.ts classified
// "unchanged" (never sent to flow-tracer at all) plus any "needs-review" candidates
// flow-tracer didn't return a fresh judgment for (reviewed but left as-is). A judgment
// whose candidate step sequence matches a carried-forward flow's steps always takes
// precedence over it (kept-with-refreshed-wording, or discarded), whether or not
// flow-tracer was actually asked to reconsider that exact candidate. Ids already used by
// a carried-forward flow are reserved first, so a newly-judged flow that happens to
// slugify to the same id gets the "-2" suffix instead of colliding.
export function buildFlows(judgments: FlowJudgment[], carryForward: Flow[] = [], graph?: Graph): Flows {
  const supersededStepKeys = new Set(judgments.map((j) => j.candidate.steps.join(">")));
  const survivingCarryForward = carryForward.filter((f) => !supersededStepKeys.has(f.steps.map((s) => s.nodeId).join(">")));

  const usedIds = new Set(survivingCarryForward.map((f) => f.id));
  const flows: Flow[] = [...survivingCarryForward];

  for (const judgment of judgments) {
    if (!judgment.keep) continue;
    if (!judgment.name || !judgment.description) {
      throw new Error(`Flow judgment for entry point "${judgment.candidate.entryPoint}" is kept but missing name/description.`);
    }

    flows.push({
      id: uniqueId(slugify(judgment.name), usedIds),
      name: judgment.name,
      description: judgment.description,
      entryPoint: judgment.candidate.entryPoint,
      steps: judgment.candidate.steps.map((nodeId, index) => ({
        nodeId,
        order: index + 1,
        ...(graph ? { dataAccess: dataAccessFor(nodeId, graph) } : {}),
      })),
    });
  }

  return { version: "1.0", flows };
}
