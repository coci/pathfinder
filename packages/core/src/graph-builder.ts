import path from "node:path";
import type { ParsedFile } from "./parser.js";
import { classifyOrmCalls } from "./orm-classifier.js";
import type { Graph, GraphEdge, GraphNode } from "./types.js";

// Resolves a relative import specifier (e.g. "./db", "../auth/tokens") against the
// set of known relative file paths in this project. Bare package specifiers
// (no leading "." ) are external and intentionally left unresolved.
function resolveModulePath(fromFile: string, specifier: string, knownFiles: Set<string>): string | undefined {
  if (!specifier.startsWith(".")) return undefined;

  const base = path.posix.join(path.posix.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.posix.join(base, "index.ts"),
    path.posix.join(base, "index.tsx"),
    path.posix.join(base, "index.js"),
  ];

  return candidates.find((c) => knownFiles.has(c));
}

// Deterministic second pass (SPEC.md §4.2): resolves each file's raw callee names
// into real GraphEdges using same-file declarations and cross-file import bindings.
// No re-parsing, no LLM calls. `modelNodes` (SPEC.md §6 milestone 9) are schema-parsed
// `kind: "model"` nodes (e.g. from parsePrismaSchema) merged in alongside the
// function/class/method nodes tree-sitter extracted, so ORM query calls can be
// classified as reads/writes/deletes edges against them in the same pass.
export function buildGraph(parsedFiles: ParsedFile[], modelNodes: GraphNode[] = []): Graph {
  const knownFiles = new Set(parsedFiles.map((f) => f.filePath));

  const nodesById = new Map<string, GraphNode>();
  for (const model of modelNodes) nodesById.set(model.id, model);
  // filePath -> (declared name -> nodeId), used both for same-file resolution and
  // as the "exports" lookup cross-file imports resolve against.
  const declarationsByFile = new Map<string, Map<string, string>>();
  const defaultExportByFile = new Map<string, string>();

  for (const file of parsedFiles) {
    const decls = new Map<string, string>();
    declarationsByFile.set(file.filePath, decls);
    if (file.defaultExportId) defaultExportByFile.set(file.filePath, file.defaultExportId);
    for (const node of file.nodes) {
      nodesById.set(node.id, node);
      // Only top-level function/class declarations are import-resolvable; methods
      // (id is "<file>#ClassName.method") are never imported directly.
      const memberSuffix = node.id.slice(file.filePath.length + 1);
      if (!memberSuffix.includes(".")) {
        decls.set(node.name, node.id);
      }
    }
  }

  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  for (const file of parsedFiles) {
    const ownDecls = declarationsByFile.get(file.filePath)!;

    // Cross-file import bindings for this file: localName -> resolved nodeId (by
    // the imported declaration's exported name in the target file).
    const importedNodeIds = new Map<string, string>();
    for (const imp of file.imports) {
      const targetFile = resolveModulePath(file.filePath, imp.sourceModule, knownFiles);
      if (!targetFile) continue;
      const nodeId =
        imp.importedName === "default"
          ? defaultExportByFile.get(targetFile)
          : declarationsByFile.get(targetFile)?.get(imp.importedName);
      if (nodeId) importedNodeIds.set(imp.localName, nodeId);
    }

    for (const [fromId, callNames] of Object.entries(file.rawCalls)) {
      if (!nodesById.has(fromId)) continue;

      for (const callName of callNames) {
        const toId = ownDecls.get(callName) ?? importedNodeIds.get(callName);
        if (!toId || toId === fromId) continue;

        const key = `${fromId}->${toId}`;
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        edges.push({ from: fromId, to: toId, type: "calls" });
      }
    }
  }

  for (const edge of edges) {
    const fromNode = nodesById.get(edge.from);
    const toNode = nodesById.get(edge.to);
    if (fromNode && !fromNode.calls.includes(edge.to)) fromNode.calls.push(edge.to);
    if (toNode && !toNode.calledBy.includes(edge.from)) toNode.calledBy.push(edge.from);
  }

  // SPEC.md §4.4: reads/writes/deletes edges against model nodes. Deliberately not
  // folded into GraphNode.calls/calledBy (which are `calls`-edge-only, per the type
  // model) — a data-access edge is a different relationship, and the dashboard reads
  // it back out via each step's `dataAccess`, not via `calls` traversal.
  if (modelNodes.length > 0) {
    const rawOrmCalls = parsedFiles.flatMap((f) => f.rawOrmCalls);
    for (const ormEdge of classifyOrmCalls(rawOrmCalls, modelNodes)) {
      if (!nodesById.has(ormEdge.from)) continue;
      const key = `${ormEdge.from}->${ormEdge.to}:${ormEdge.type}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push(ormEdge);
    }
  }

  return {
    version: "1.0",
    generatedAt: new Date().toISOString(),
    nodes: [...nodesById.values()],
    edges,
  };
}
