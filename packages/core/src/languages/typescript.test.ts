import { describe, expect, it } from "vitest";
import { createTypeScriptParser } from "./typescript.js";

const parser = createTypeScriptParser();

describe("createTypeScriptParser", () => {
  it("extracts a top-level function declaration", () => {
    const { nodes } = parser.parseFile("src/util.ts", "function add(a: number, b: number) { return a + b; }");
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      id: "src/util.ts#add",
      kind: "function",
      name: "add",
      filePath: "src/util.ts",
    });
    expect(nodes[0].sourceHash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("extracts an exported arrow function assigned to a const", () => {
    const { nodes } = parser.parseFile("src/handler.ts", 'export const handler = () => { return "ok"; };');
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ id: "src/handler.ts#handler", kind: "function", name: "handler" });
  });

  it("extracts a class and its methods with disambiguated IDs", () => {
    const source = `
      export class Widget {
        render() { return 1; }
        static create() { return new Widget(); }
      }
    `;
    const { nodes } = parser.parseFile("src/widget.ts", source);
    const ids = nodes.map((n) => n.id).sort();
    expect(ids).toEqual(["src/widget.ts#Widget", "src/widget.ts#Widget.create", "src/widget.ts#Widget.render"]);
    expect(nodes.find((n) => n.id.endsWith(".render"))?.kind).toBe("method");
    expect(nodes.find((n) => n.id === "src/widget.ts#Widget")?.kind).toBe("class");
  });

  it("records raw call names seen inside a function body", () => {
    const { nodes, rawCalls } = parser.parseFile(
      "src/login.ts",
      "function loginUser(email) { const user = findUserByEmail(email); return issueToken(user); }",
    );
    expect(rawCalls[nodes[0].id]).toEqual(["findUserByEmail", "issueToken"]);
  });

  it("records member-expression calls by property name", () => {
    const { nodes, rawCalls } = parser.parseFile("src/db.ts", "function save(x) { return db.insert(x); }");
    expect(rawCalls[nodes[0].id]).toEqual(["insert"]);
  });

  it("extracts named and default imports", () => {
    const { imports } = parser.parseFile(
      "src/routes.ts",
      'import { loginUser } from "./login";\nimport Db from "./db";\n',
    );
    expect(imports).toContainEqual({ localName: "loginUser", importedName: "loginUser", sourceModule: "./login" });
    expect(imports).toContainEqual({ localName: "Db", importedName: "default", sourceModule: "./db" });
  });

  it("gives identical sourceHash for identical source and different hash for different source", () => {
    const a = parser.parseFile("src/a.ts", "function f() { return 1; }");
    const b = parser.parseFile("src/b.ts", "function f() { return 1; }");
    const c = parser.parseFile("src/c.ts", "function f() { return 2; }");
    expect(a.nodes[0].sourceHash).toBe(b.nodes[0].sourceHash);
    expect(a.nodes[0].sourceHash).not.toBe(c.nodes[0].sourceHash);
  });
});
