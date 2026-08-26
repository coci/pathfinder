// Data model mirrors SPEC.md §4.4 (.pf/graph.json and .pf/flows.json).

export type NodeKind = "function" | "class" | "method" | "model";

// SPEC.md §6 milestone 3: how a node was identified as a flow starting point.
// "override" comes from PathfinderConfig.entryPointOverrides, not pattern detection.
export type EntryPointKind = "http-route" | "cli-main" | "cli-arg-parser" | "override";

// SPEC.md §4.4: best-effort ORM-reported field name/type pair on a `kind: "model"` node.
export interface ModelField {
  name: string;
  type: string;
}

export interface GraphNode {
  id: string; // e.g. "src/auth/login.ts#loginUser"
  kind: NodeKind;
  name: string;
  filePath: string;
  layer?: string; // API | Service | Data | UI | Utility | ...
  summary?: string;
  calls: string[];
  calledBy: string[];
  sourceHash: string;
  isEntryPoint?: boolean;
  entryPointKind?: EntryPointKind;
  // kind: "model" only (SPEC.md §4.4).
  fields?: ModelField[];
  tableName?: string;
}

// SPEC.md §4.4: a reads/writes/deletes edge always goes from a function/method node to
// a model node, classified via a static per-ORM method-name lookup table (§4.2) — not
// general SQL/data-flow analysis.
export type EdgeType = "calls" | "reads" | "writes" | "deletes";

export interface GraphEdge {
  from: string;
  to: string;
  type: EdgeType;
}

export interface Graph {
  version: string;
  generatedAt: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// SPEC.md §4.4: derived from the step node's outgoing reads/writes/deletes edges at
// flow-build time and inlined onto the step (unlike node-level `summary`, which is
// looked up from graph.json by nodeId rather than duplicated).
export interface DataAccess {
  modelId: string;
  operation: "reads" | "writes" | "deletes";
}

export interface FlowStep {
  nodeId: string;
  order: number;
  dataAccess?: DataAccess[];
}

export interface Flow {
  id: string;
  name: string;
  description: string;
  entryPoint: string;
  steps: FlowStep[];
}

export interface Flows {
  version: string;
  flows: Flow[];
}

export type PathfinderMode = "manual" | "auto";

export interface PathfinderConfig {
  language: string;
  scopedPaths?: string[];
  entryPointOverrides?: string[];
  mode: PathfinderMode;
}
