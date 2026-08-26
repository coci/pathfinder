import { createHash } from "node:crypto";
import type { GraphNode, ModelField } from "../types.js";

// SPEC.md §4.4/§6 milestone 9: Prisma's schema.prisma is a declarative DSL, not TS/JS,
// so tree-sitter's TS/JS grammar doesn't apply — this is a small line-based parser
// specific to the `model <Name> { ... }` block shape, not a general Prisma AST parser.
// Establishes the pattern any future schema format (TypeORM/Mongoose/Sequelize
// decorator-based entities) would follow: its own lightweight extractor producing the
// same `kind: "model"` GraphNode shape.

function sourceHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

// `@@map("table_name")` sets the underlying table name when it differs from the
// model's code-level name (SPEC.md §4.4's `tableName` field).
const MAP_ATTRIBUTE = /@@map\(\s*"([^"]+)"\s*\)/;

// A field line's leading `name Type` tokens, e.g. "id String @id @default(cuid())" or
// "posts Post[]" or "author User?". Relation/list/optional modifiers are stripped from
// the reported type so `fields` stays a simple name/type pair per SPEC.md §4.4 — no
// attempt to model relations/cascades (explicitly out of scope, SPEC.md §4.4).
const FIELD_LINE = /^(\w+)\s+(\w+)(\[\])?(\?)?/;

interface RawModelBlock {
  name: string;
  body: string;
  fullText: string;
}

function extractModelBlocks(source: string): RawModelBlock[] {
  const blocks: RawModelBlock[] = [];
  const modelStart = /model\s+(\w+)\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = modelStart.exec(source))) {
    const bodyStart = match.index + match[0].length;
    let depth = 1;
    let i = bodyStart;
    while (i < source.length && depth > 0) {
      if (source[i] === "{") depth += 1;
      else if (source[i] === "}") depth -= 1;
      i += 1;
    }
    const body = source.slice(bodyStart, i - 1);
    const fullText = source.slice(match.index, i);
    blocks.push({ name: match[1], body, fullText });
  }

  return blocks;
}

function parseFields(body: string): ModelField[] {
  const fields: ModelField[] = [];
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
    const fieldMatch = FIELD_LINE.exec(line);
    if (!fieldMatch) continue;
    fields.push({ name: fieldMatch[1], type: fieldMatch[2] });
  }
  return fields;
}

// Parses a schema.prisma file's `model` blocks into `kind: "model"` GraphNodes
// (SPEC.md §4.4). `relativeFilePath` follows the same repo-relative convention as
// `LanguageParser.parseFile` so model node IDs (`<file>#ModelName`) sit in the same
// namespace as function/class/method node IDs.
export function parsePrismaSchema(relativeFilePath: string, source: string): GraphNode[] {
  return extractModelBlocks(source).map(({ name, body, fullText }): GraphNode => {
    const mapMatch = MAP_ATTRIBUTE.exec(body);
    return {
      id: `${relativeFilePath}#${name}`,
      kind: "model",
      name,
      filePath: relativeFilePath,
      calls: [],
      calledBy: [],
      sourceHash: sourceHash(fullText),
      fields: parseFields(body),
      ...(mapMatch ? { tableName: mapMatch[1] } : {}),
    };
  });
}
