import type { ParsedFile, RawEntryPointHint } from "./parser.js";
import type { Graph, PathfinderConfig } from "./types.js";

// Deterministic pass, run after buildGraph() (SPEC.md §6 milestone 3): resolves each
// file's raw entry-point hints into real node IDs and flags the matching GraphNodes.
// Named-reference route handlers (`app.get("/x", loginHandler)`) carry a bare
// identifier as their hint's nodeId, resolved against that file's own top-level
// declarations — the same same-file resolution graph-builder.ts already does for
// raw calls. Synthesized inline-handler nodes and declaration-based hints (main(),
// process.argv) already carry a full node ID and pass through unchanged.
export function resolveEntryPoints(graph: Graph, parsedFiles: ParsedFile[], config?: PathfinderConfig): Graph {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));

  const applyHint = (nodeId: string, hint: Pick<RawEntryPointHint, "kind">) => {
    const node = nodesById.get(nodeId);
    if (!node) return;
    if (node.isEntryPoint) return; // first match wins; don't overwrite an existing kind
    node.isEntryPoint = true;
    node.entryPointKind = hint.kind;
  };

  for (const file of parsedFiles) {
    const ownDecls = new Map<string, string>();
    for (const node of file.nodes) {
      const memberSuffix = node.id.slice(file.filePath.length + 1);
      if (!memberSuffix.includes(".")) ownDecls.set(node.name, node.id);
    }

    for (const hint of file.rawEntryPointHints) {
      const resolvedId = nodesById.has(hint.nodeId) ? hint.nodeId : ownDecls.get(hint.nodeId);
      if (resolvedId) applyHint(resolvedId, hint);
    }
  }

  for (const nodeId of config?.entryPointOverrides ?? []) {
    applyHint(nodeId, { kind: "override" });
  }

  return graph;
}
