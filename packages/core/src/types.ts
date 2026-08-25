// Data model mirrors SPEC.md §4.4 (.pf/graph.json and .pf/flows.json).

export type NodeKind = "function" | "class" | "method";

// SPEC.md §6 milestone 3: how a node was identified as a flow starting point.
// "override" comes from PathfinderConfig.entryPointOverrides, not pattern detection.
export type EntryPointKind = "http-route" | "cli-main" | "cli-arg-parser" | "override";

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
}

export type EdgeType = "calls";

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

export interface FlowStep {
  nodeId: string;
  order: number;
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
