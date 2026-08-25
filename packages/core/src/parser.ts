import type { GraphEdge, GraphNode } from "./types.js";

// Language-pluggable parsing interface (SPEC.md §6 milestone 2, §7).
// TypeScript/JavaScript is the first implementation, wired up in milestone 2.
// Additional languages (e.g. Python, milestone 12) implement this same interface.
export interface LanguageParser {
  readonly language: string;
  readonly fileExtensions: string[];
  parseFile(filePath: string, source: string): ParsedFile;
}

export interface ParsedFile {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export function getParser(_language: string): LanguageParser {
  throw new Error("Not implemented: parser wiring lands in milestone 2 (SPEC.md §6).");
}
