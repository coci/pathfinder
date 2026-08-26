import { useMemo, useState, type ChangeEvent } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  type Edge,
  type Node,
  type NodeProps,
} from "reactflow";
import "reactflow/dist/style.css";
import dagre from "@dagrejs/dagre";
import type { EdgeType, Graph, GraphNode } from "@pathfinder/core";

// SPEC.md §4.7 secondary view: full call graph, pannable/zoomable/searchable,
// color-coded by architectural layer. `model` nodes (SPEC.md §4.4, milestone 9) get a
// distinct shape/style (diamond-ish rotated square, dashed border) instead of a layer
// color, so schema entities read as a different kind of thing from functions/classes/
// methods at a glance.
const LAYER_COLORS: Record<string, string> = {
  API: "#2563eb",
  Service: "#16a34a",
  Data: "#d97706",
  UI: "#db2777",
  Utility: "#6b7280",
};
const DEFAULT_COLOR = "#94a3b8";

function layerColor(layer: string | undefined): string {
  return (layer && LAYER_COLORS[layer]) ?? DEFAULT_COLOR;
}

// Data-access edges (SPEC.md §4.4, milestone 9) get their own colors, distinct from
// plain `calls` edges, so a function-to-model relationship reads differently at a
// glance from a function-to-function call.
const EDGE_COLORS: Record<EdgeType, string> = {
  calls: "#94a3b8",
  reads: "#2563eb",
  writes: "#16a34a",
  deletes: "#dc2626",
};

const NODE_WIDTH = 190;
const NODE_HEIGHT = 56;

function layoutGraph(
  nodes: GraphNode[],
  edges: { from: string; to: string; type: EdgeType }[],
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "LR", nodesep: 24, ranksep: 80 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    if (g.hasNode(edge.from) && g.hasNode(edge.to)) g.setEdge(edge.from, edge.to);
  }

  dagre.layout(g);

  const flowNodes: Node[] = nodes.map((node) => {
    const pos = g.node(node.id);
    const isModel = node.kind === "model";
    return {
      id: node.id,
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 },
      data: { node },
      style: {
        width: NODE_WIDTH,
        border: isModel ? `2px dashed ${layerColor(node.layer)}` : `2px solid ${layerColor(node.layer)}`,
        borderRadius: isModel ? 4 : 8,
        padding: 8,
        background: "var(--rf-node-bg, #fff)",
        fontSize: 12,
      },
    } satisfies Node;
  });

  const flowEdges: Edge[] = edges
    .filter((edge) => g.hasNode(edge.from) && g.hasNode(edge.to))
    .map((edge) => ({
      id: `${edge.from}->${edge.to}:${edge.type}`,
      source: edge.from,
      target: edge.to,
      animated: false,
      style: { stroke: EDGE_COLORS[edge.type] },
      ...(edge.type !== "calls" ? { label: edge.type, labelStyle: { fontSize: 10 } } : {}),
    }));

  return { nodes: flowNodes, edges: flowEdges };
}

function StructuralNodeLabel({ node }: { node: GraphNode }) {
  return (
    <div>
      <div style={{ fontWeight: 600 }}>
        {node.kind === "model" && <span title="Data model">◆ </span>}
        {node.name}
      </div>
      <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{node.filePath}</div>
    </div>
  );
}

export function StructuralGraph({ graph }: { graph: Graph }) {
  const [search, setSearch] = useState("");

  const { nodes, edges } = useMemo(() => layoutGraph(graph.nodes, graph.edges), [graph]);

  const query = search.trim().toLowerCase();
  const matchedIds = useMemo(() => {
    if (!query) return undefined;
    return new Set(
      graph.nodes
        .filter((n: GraphNode) => n.name.toLowerCase().includes(query) || n.filePath.toLowerCase().includes(query))
        .map((n: GraphNode) => n.id),
    );
  }, [graph.nodes, query]);

  const styledNodes = useMemo(
    () =>
      nodes.map((n) => {
        const matched = !matchedIds || matchedIds.has(n.id);
        return {
          ...n,
          data: n.data as { node: GraphNode },
          style: { ...n.style, opacity: matched ? 1 : 0.2 },
        };
      }),
    [nodes, matchedIds],
  );

  const nodeTypes = useMemo(
    () => ({
      default: ({ data }: NodeProps<{ node: GraphNode }>) => <StructuralNodeLabel node={data.node} />,
    }),
    [],
  );

  return (
    <div className="structural-graph">
      <div className="structural-graph__toolbar">
        <input
          type="search"
          placeholder="Search by name or file..."
          value={search}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
          aria-label="Search structural graph"
        />
        <ul className="structural-graph__legend">
          {Object.entries(LAYER_COLORS).map(([layer, color]) => (
            <li key={layer}>
              <span className="structural-graph__swatch" style={{ background: color }} />
              {layer}
            </li>
          ))}
          <li>
            <span className="structural-graph__swatch structural-graph__swatch--model" />
            Model
          </li>
        </ul>
      </div>
      <div className="structural-graph__canvas">
        <ReactFlow nodes={styledNodes} edges={edges} nodeTypes={nodeTypes} fitView proOptions={{ hideAttribution: true }}>
          <Background />
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </div>
    </div>
  );
}
