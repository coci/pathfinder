import { describe, expect, it } from "vitest";
import { buildGraph } from "./graph-builder.js";
import { createTypeScriptParser } from "./languages/typescript.js";
import { parsePrismaSchema } from "./schema/prisma.js";

const parser = createTypeScriptParser();

describe("buildGraph", () => {
  it("resolves a same-file call into an edge", () => {
    const file = parser.parseFile(
      "src/math.ts",
      "function add(a, b) { return a + b; }\nfunction addTwice(a, b) { return add(add(a, b), 0); }",
    );
    const graph = buildGraph([file]);

    expect(graph.edges).toContainEqual({
      from: "src/math.ts#addTwice",
      to: "src/math.ts#add",
      type: "calls",
    });
    const addTwice = graph.nodes.find((n) => n.id === "src/math.ts#addTwice")!;
    expect(addTwice.calls).toEqual(["src/math.ts#add"]);
    const add = graph.nodes.find((n) => n.id === "src/math.ts#add")!;
    expect(add.calledBy).toEqual(["src/math.ts#addTwice"]);
  });

  it("resolves a cross-file call via a named import", () => {
    const dbFile = parser.parseFile("src/db/users.ts", "export function findUserByEmail(email) { return null; }");
    const loginFile = parser.parseFile(
      "src/auth/login.ts",
      'import { findUserByEmail } from "../db/users";\nfunction loginUser(email) { return findUserByEmail(email); }',
    );

    const graph = buildGraph([dbFile, loginFile]);

    expect(graph.edges).toContainEqual({
      from: "src/auth/login.ts#loginUser",
      to: "src/db/users.ts#findUserByEmail",
      type: "calls",
    });
  });

  it("resolves a cross-file call via a default import", () => {
    const dbFile = parser.parseFile("src/db.ts", "export default function connect() { return true; }");
    const appFile = parser.parseFile(
      "src/app.ts",
      'import connect from "./db";\nfunction start() { return connect(); }',
    );

    const graph = buildGraph([dbFile, appFile]);

    expect(graph.edges).toContainEqual({
      from: "src/app.ts#start",
      to: "src/db.ts#connect",
      type: "calls",
    });
  });

  it("silently drops calls to unresolvable external/dynamic callees", () => {
    const file = parser.parseFile(
      "src/util.ts",
      'import { readFileSync } from "fs";\nfunction load() { return readFileSync("x"); }',
    );
    const graph = buildGraph([file]);
    expect(graph.edges).toEqual([]);
  });

  it("does not resolve a call to a class method as a bare identifier call", () => {
    const file = parser.parseFile(
      "src/widget.ts",
      "class Widget { render() { return 1; } }\nfunction run() { return render(); }",
    );
    const graph = buildGraph([file]);
    // "render" is a method, not a top-level declaration, so it must not resolve.
    expect(graph.edges).toEqual([]);
  });

  it("produces a Graph with version and generatedAt", () => {
    const file = parser.parseFile("src/a.ts", "function f() {}");
    const graph = buildGraph([file]);
    expect(graph.version).toBe("1.0");
    expect(() => new Date(graph.generatedAt).toISOString()).not.toThrow();
  });

  describe("model nodes and data-access edges", () => {
    const modelNodes = parsePrismaSchema("prisma/schema.prisma", "model User {\n  id String @id\n}\n");

    it("merges model nodes into the graph's nodes", () => {
      const file = parser.parseFile("src/db/users.ts", "function f() {}");
      const graph = buildGraph([file], modelNodes);
      expect(graph.nodes.find((n) => n.id === "prisma/schema.prisma#User")).toMatchObject({ kind: "model" });
    });

    it("classifies a recognized ORM call as a reads/writes/deletes edge against the model", () => {
      const file = parser.parseFile(
        "src/db/users.ts",
        "function findUserByEmail(email) { return prisma.user.findUnique({ where: { email } }); }",
      );
      const graph = buildGraph([file], modelNodes);

      expect(graph.edges).toContainEqual({
        from: "src/db/users.ts#findUserByEmail",
        to: "prisma/schema.prisma#User",
        type: "reads",
      });
    });

    it("does not add data-access edges to GraphNode.calls/calledBy", () => {
      const file = parser.parseFile(
        "src/db/users.ts",
        "function findUserByEmail(email) { return prisma.user.findUnique({ where: { email } }); }",
      );
      const graph = buildGraph([file], modelNodes);
      const fn = graph.nodes.find((n) => n.id === "src/db/users.ts#findUserByEmail")!;
      expect(fn.calls).toEqual([]);
      const model = graph.nodes.find((n) => n.id === "prisma/schema.prisma#User")!;
      expect(model.calledBy).toEqual([]);
    });

    it("does not classify a call whose receiver doesn't match any known model", () => {
      const file = parser.parseFile(
        "src/db/posts.ts",
        "function findPost(id) { return prisma.post.findUnique({ where: { id } }); }",
      );
      const graph = buildGraph([file], modelNodes);
      expect(graph.edges).toEqual([]);
    });

    it("is a no-op when no model nodes are passed", () => {
      const file = parser.parseFile(
        "src/db/users.ts",
        "function findUserByEmail(email) { return prisma.user.findUnique({ where: { email } }); }",
      );
      const graph = buildGraph([file]);
      expect(graph.edges).toEqual([]);
      expect(graph.nodes).toHaveLength(1);
    });
  });
});
