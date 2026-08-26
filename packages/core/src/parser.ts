import type { EntryPointKind, GraphEdge, GraphNode } from "./types.js";
import type { RawOrmCall } from "./orm-classifier.js";
import { createTypeScriptParser } from "./languages/typescript.js";

// Language-pluggable parsing interface (SPEC.md §6 milestone 2, §7).
// TypeScript/JavaScript is the first implementation. Additional languages
// (e.g. Python, milestone 12) implement this same interface.
export interface LanguageParser {
  readonly language: string;
  readonly fileExtensions: string[];
  parseFile(filePath: string, source: string): ParsedFile;
}

// A raw (unresolved) import binding extracted from a single file, consumed only
// by graph-builder.ts for cross-file call resolution.
export interface RawImport {
  localName: string;
  importedName: string;
  sourceModule: string;
}

// An unresolved entry-point signal (SPEC.md §6 milestone 3). `nodeId` is a full node
// ID when the parser already knows it (e.g. a synthesized inline-handler node or a
// top-level declaration flagging itself), or a bare identifier name when it refers to
// a handler passed by reference (`app.get("/x", loginHandler)`) — resolved against
// the file's own declarations by entry-points.ts, the same way graph-builder.ts
// resolves same-file raw calls.
export interface RawEntryPointHint {
  nodeId: string;
  kind: EntryPointKind;
  detail?: string;
}

export interface ParsedFile {
  filePath: string;
  nodes: GraphNode[];
  // Always empty from parseFile() — edges require cross-file resolution, done by
  // graph-builder.ts. Kept on this type so ParsedFile stays a valid intermediate
  // shape for a future language whose parser can resolve edges in one pass.
  edges: GraphEdge[];
  // node ID -> raw callee identifier/property names seen in that node's body,
  // not yet resolved to full node IDs.
  rawCalls: Record<string, string[]>;
  imports: RawImport[];
  // Node ID of this file's `export default`, if any — used to resolve
  // `import Foo from "./foo"` bindings across files.
  defaultExportId?: string;
  rawEntryPointHints: RawEntryPointHint[];
  // Member-chain call sites (SPEC.md §6 milestone 9), e.g. `prisma.user.create(...)`,
  // consumed only by orm-classifier.ts to detect reads/writes/deletes against model
  // nodes. A strict superset of what rawCalls captures for the same call sites (which
  // only records the final property name) — kept separate rather than folded into
  // rawCalls since graph-builder.ts's `calls` edge resolution has no use for the full
  // receiver chain.
  rawOrmCalls: RawOrmCall[];
}

const parsers: Record<string, () => LanguageParser> = {
  typescript: createTypeScriptParser,
};

export function getParser(language: string): LanguageParser {
  const factory = parsers[language];
  if (!factory) {
    throw new Error(`No parser registered for language "${language}".`);
  }
  return factory();
}
