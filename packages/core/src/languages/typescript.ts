import { createHash } from "node:crypto";
import path from "node:path";
import Parser, { type SyntaxNode } from "tree-sitter";
import TypeScript from "tree-sitter-typescript";
import JavaScript from "tree-sitter-javascript";
import type { LanguageParser, ParsedFile, RawEntryPointHint, RawImport } from "../parser.js";
import type { GraphNode, NodeKind } from "../types.js";
import type { RawOrmCall } from "../orm-classifier.js";

const FUNCTION_VALUE_TYPES = new Set(["arrow_function", "function_expression"]);
// SPEC.md §6 milestone 3: known Express-style HTTP route registration methods.
const HTTP_ROUTE_METHODS = new Set(["get", "post", "put", "delete", "patch", "all", "use"]);

function sourceHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function grammarForPath(filePath: string): Parser.Language {
  const ext = path.extname(filePath);
  switch (ext) {
    case ".tsx":
      return TypeScript.tsx as Parser.Language;
    case ".ts":
      return TypeScript.typescript as Parser.Language;
    case ".jsx":
    case ".js":
    case ".mjs":
    case ".cjs":
    default:
      return JavaScript as unknown as Parser.Language;
  }
}

function collectCallNames(bodyNode: SyntaxNode): string[] {
  const calls: string[] = [];
  for (const call of bodyNode.descendantsOfType("call_expression")) {
    const callee = call.childForFieldName("function");
    if (!callee) continue;
    // Only plain identifier calls (`foo()`) and simple member calls (`obj.foo()`)
    // are resolved here; the callee name recorded is what graph-builder.ts matches
    // against declarations and import bindings.
    if (callee.type === "identifier") {
      calls.push(callee.text);
    } else if (callee.type === "member_expression") {
      const property = callee.childForFieldName("property");
      if (property) calls.push(property.text);
    }
  }
  return calls;
}

// Flattens a (possibly chained) member-expression callee into its dotted segments,
// e.g. `prisma.user.create` -> ["prisma", "user", "create"]. Returns undefined for
// anything that isn't a plain identifier/member chain (computed access, call
// expressions in the chain, etc.) — those aren't ORM-classifiable call shapes.
function flattenMemberChain(node: SyntaxNode): string[] | undefined {
  if (node.type === "identifier") return [node.text];
  if (node.type !== "member_expression") return undefined;

  const object = node.childForFieldName("object");
  const property = node.childForFieldName("property");
  if (!object || !property) return undefined;

  const base = flattenMemberChain(object);
  if (!base) return undefined;
  return [...base, property.text];
}

// SPEC.md §6 milestone 9: member-chain call sites (`prisma.user.create(...)`) for
// orm-classifier.ts to match against known model names. Only chains of 3+ segments
// (receiver.model.method) are useful here; collectCallNames already captures the bare
// method-name half of the same call sites for ordinary graph-edge resolution.
function collectOrmCalls(bodyNode: SyntaxNode, fromId: string): RawOrmCall[] {
  const calls: RawOrmCall[] = [];
  for (const call of bodyNode.descendantsOfType("call_expression")) {
    const callee = call.childForFieldName("function");
    if (!callee || callee.type !== "member_expression") continue;
    const chain = flattenMemberChain(callee);
    if (!chain || chain.length < 3) continue;
    calls.push({ fromId, receiverChain: chain.slice(0, -1), method: chain.at(-1)! });
  }
  return calls;
}

function collectImports(root: SyntaxNode): RawImport[] {
  const imports: RawImport[] = [];
  for (const stmt of root.namedChildren) {
    if (stmt.type !== "import_statement") continue;
    const sourceNode = stmt.childForFieldName("source");
    const sourceModule = sourceNode ? sourceNode.text.slice(1, -1) : "";
    const clause = stmt.namedChildren.find((c) => c.type === "import_clause");
    if (!clause) continue;

    for (const part of clause.namedChildren) {
      if (part.type === "identifier") {
        // default import: `import Foo from "./foo"`
        imports.push({ localName: part.text, importedName: "default", sourceModule });
      } else if (part.type === "namespace_import") {
        // `import * as foo from "./foo"` — not individually resolvable, skip.
      } else if (part.type === "named_imports") {
        for (const spec of part.namedChildren) {
          if (spec.type !== "import_specifier") continue;
          const nameNode = spec.childForFieldName("name");
          const aliasNode = spec.childForFieldName("alias");
          if (!nameNode) continue;
          imports.push({
            localName: aliasNode ? aliasNode.text : nameNode.text,
            importedName: nameNode.text,
            sourceModule,
          });
        }
      }
    }
  }
  return imports;
}

interface Extracted {
  node: GraphNode;
  rawCalls: string[];
  rawOrmCalls: RawOrmCall[];
  body: SyntaxNode;
}

// Detects `<receiver>.<httpMethod>(path, ...handlers)` (Express-style routes) anywhere
// in the file. For an inline handler (arrow/function expression), synthesizes a graph
// node so entry-point detection has something real to point at — milestone 2's
// extractor only captured named top-level declarations, not inline call arguments.
// For a named-reference handler (`app.get("/x", loginHandler)`), no node is created —
// `loginHandler` is already extracted elsewhere; only a hint naming it is emitted,
// resolved against the file's own declarations later by entry-points.ts.
function collectHttpRouteHints(root: SyntaxNode, relativeFilePath: string): { extracted: Extracted[]; hints: RawEntryPointHint[] } {
  const extracted: Extracted[] = [];
  const hints: RawEntryPointHint[] = [];

  for (const call of root.descendantsOfType("call_expression")) {
    const callee = call.childForFieldName("function");
    if (!callee || callee.type !== "member_expression") continue;
    const method = callee.childForFieldName("property");
    if (!method || !HTTP_ROUTE_METHODS.has(method.text)) continue;

    const args = call.childForFieldName("arguments");
    if (!args) continue;
    const argList = args.namedChildren;
    const pathArg = argList.find((a) => a.type === "string");
    const handlerArg = [...argList].reverse().find((a) => FUNCTION_VALUE_TYPES.has(a.type) || a.type === "identifier");
    if (!pathArg || !handlerArg) continue;

    const routePath = pathArg.text.slice(1, -1);
    const detail = `${method.text} ${routePath}`;

    if (FUNCTION_VALUE_TYPES.has(handlerArg.type)) {
      const id = `${relativeFilePath}#${method.text}:${routePath}`;
      extracted.push({
        node: {
          id,
          kind: "function",
          name: detail,
          filePath: relativeFilePath,
          calls: [],
          calledBy: [],
          sourceHash: sourceHash(handlerArg.text),
        },
        rawCalls: collectCallNames(handlerArg),
        rawOrmCalls: collectOrmCalls(handlerArg, id),
        body: handlerArg,
      });
      hints.push({ nodeId: id, kind: "http-route", detail });
    } else {
      // Named reference — resolved against this file's own declarations later.
      hints.push({ nodeId: handlerArg.text, kind: "http-route", detail });
    }
  }

  return { extracted, hints };
}

function isRequireMainGuard(ifStmt: SyntaxNode): boolean {
  const condition = ifStmt.childForFieldName("condition");
  const binary = condition?.namedChildren.find((c) => c.type === "binary_expression") ?? condition;
  if (!binary || binary.type !== "binary_expression") return false;
  const left = binary.childForFieldName("left");
  const right = binary.childForFieldName("right");
  return (
    (left?.text === "require.main" && right?.text === "module") ||
    (left?.text === "module" && right?.text === "require.main")
  );
}

// `if (require.main === module) { fn(); }` (SPEC.md §6 milestone 3, Node CommonJS
// main-module convention) — flags `fn` if the guard's body is a single call to a
// top-level function. Arbitrary inline code in the guard isn't synthesized into a
// node, matching the parser-extension scope decided for this milestone.
function collectRequireMainHint(root: SyntaxNode): RawEntryPointHint | undefined {
  for (const stmt of root.namedChildren) {
    if (stmt.type !== "if_statement" || !isRequireMainGuard(stmt)) continue;
    const body = stmt.childForFieldName("consequence");
    const firstStmt = body?.namedChildren[0];
    const call = firstStmt?.type === "expression_statement" ? firstStmt.namedChildren[0] : undefined;
    if (call?.type !== "call_expression") continue;
    const callee = call.childForFieldName("function");
    if (callee?.type === "identifier") {
      return { nodeId: callee.text, kind: "cli-main", detail: "require.main === module" };
    }
  }
  return undefined;
}

// A body that directly references `process.argv` (SPEC.md §6 milestone 3: narrow CLI
// heuristic; general CLI-framework detection is left to the LLM fallback, milestone 5).
function referencesProcessArgv(bodyNode: SyntaxNode): boolean {
  return bodyNode.descendantsOfType("member_expression").some((m) => m.text === "process.argv");
}

function extractFromDeclaration(
  decl: SyntaxNode,
  kind: NodeKind,
  name: string,
  id: string,
  relativeFilePath: string,
): Extracted {
  const body = decl.childForFieldName("body") ?? decl;
  return {
    node: {
      id,
      kind,
      name,
      filePath: relativeFilePath,
      calls: [],
      calledBy: [],
      sourceHash: sourceHash(decl.text),
    },
    rawCalls: collectCallNames(body),
    rawOrmCalls: collectOrmCalls(body, id),
    body,
  };
}

interface WalkResult {
  extracted: Extracted[];
  defaultExportId?: string;
}

function walkTopLevel(root: SyntaxNode, relativeFilePath: string): WalkResult {
  const results: Extracted[] = [];
  let defaultExportId: string | undefined;

  for (const stmt of root.namedChildren) {
    // `export function foo() {}` / `export default function foo() {}` wrap the
    // real declaration one level deeper.
    const isDefaultExport = stmt.type === "export_statement" && stmt.children.some((c) => c.type === "default");
    const node =
      stmt.type === "export_statement"
        ? (stmt.namedChildren.find((c) =>
            ["function_declaration", "class_declaration", "lexical_declaration", "variable_declaration"].includes(
              c.type,
            ),
          ) ?? stmt)
        : stmt;

    if (node.type === "function_declaration") {
      const nameNode = node.childForFieldName("name");
      if (!nameNode) continue;
      const id = `${relativeFilePath}#${nameNode.text}`;
      results.push(extractFromDeclaration(node, "function", nameNode.text, id, relativeFilePath));
      if (isDefaultExport) defaultExportId = id;
    } else if (node.type === "class_declaration") {
      const classNameNode = node.childForFieldName("name");
      if (!classNameNode) continue;
      const className = classNameNode.text;
      const classId = `${relativeFilePath}#${className}`;
      results.push(extractFromDeclaration(node, "class", className, classId, relativeFilePath));
      if (isDefaultExport) defaultExportId = classId;

      const classBody = node.childForFieldName("body");
      if (classBody) {
        for (const member of classBody.namedChildren) {
          if (member.type !== "method_definition") continue;
          const methodNameNode = member.childForFieldName("name");
          if (!methodNameNode) continue;
          const methodName = methodNameNode.text;
          results.push(
            extractFromDeclaration(
              member,
              "method",
              methodName,
              `${relativeFilePath}#${className}.${methodName}`,
              relativeFilePath,
            ),
          );
        }
      }
    } else if (node.type === "lexical_declaration" || node.type === "variable_declaration") {
      for (const declarator of node.namedChildren) {
        if (declarator.type !== "variable_declarator") continue;
        const nameNode = declarator.childForFieldName("name");
        const valueNode = declarator.childForFieldName("value");
        if (!nameNode || !valueNode || !FUNCTION_VALUE_TYPES.has(valueNode.type)) continue;
        results.push(
          extractFromDeclaration(
            declarator,
            "function",
            nameNode.text,
            `${relativeFilePath}#${nameNode.text}`,
            relativeFilePath,
          ),
        );
      }
    }
  }

  return { extracted: results, defaultExportId };
}

// `main()` convention + `process.argv` heuristic (SPEC.md §6 milestone 3): a top-level
// function literally named "main", or one whose own body references `process.argv`
// directly.
function collectDeclarationEntryPointHints(extracted: Extracted[]): RawEntryPointHint[] {
  const hints: RawEntryPointHint[] = [];
  for (const { node, body } of extracted) {
    if (node.kind !== "function") continue;
    if (node.name === "main") {
      hints.push({ nodeId: node.id, kind: "cli-main", detail: "main()" });
    } else if (referencesProcessArgv(body)) {
      hints.push({ nodeId: node.id, kind: "cli-arg-parser", detail: "process.argv" });
    }
  }
  return hints;
}

export function createTypeScriptParser(): LanguageParser {
  return {
    language: "typescript",
    fileExtensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
    parseFile(filePath: string, source: string): ParsedFile {
      const parser = new Parser();
      parser.setLanguage(grammarForPath(filePath));
      const tree = parser.parse(source);
      const relativeFilePath = filePath;

      const { extracted, defaultExportId } = walkTopLevel(tree.rootNode, relativeFilePath);
      const imports = collectImports(tree.rootNode);
      const { extracted: routeExtracted, hints: routeHints } = collectHttpRouteHints(tree.rootNode, relativeFilePath);
      const requireMainHint = collectRequireMainHint(tree.rootNode);
      const declarationHints = collectDeclarationEntryPointHints(extracted);

      const allExtracted = [...extracted, ...routeExtracted];
      const rawEntryPointHints = [
        ...routeHints,
        ...declarationHints,
        ...(requireMainHint ? [requireMainHint] : []),
      ];

      return {
        filePath: relativeFilePath,
        nodes: allExtracted.map((e) => e.node),
        edges: [],
        rawCalls: Object.fromEntries(allExtracted.map((e) => [e.node.id, e.rawCalls])),
        rawOrmCalls: allExtracted.flatMap((e) => e.rawOrmCalls),
        imports,
        defaultExportId,
        rawEntryPointHints,
      };
    },
  };
}
