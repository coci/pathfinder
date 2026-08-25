import { createHash } from "node:crypto";
import path from "node:path";
import Parser, { type SyntaxNode } from "tree-sitter";
import TypeScript from "tree-sitter-typescript";
import JavaScript from "tree-sitter-javascript";
import type { LanguageParser, ParsedFile, RawImport } from "../parser.js";
import type { GraphNode, NodeKind } from "../types.js";

const FUNCTION_VALUE_TYPES = new Set(["arrow_function", "function_expression"]);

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

      return {
        filePath: relativeFilePath,
        nodes: extracted.map((e) => e.node),
        edges: [],
        rawCalls: Object.fromEntries(extracted.map((e) => [e.node.id, e.rawCalls])),
        imports,
        defaultExportId,
      };
    },
  };
}
