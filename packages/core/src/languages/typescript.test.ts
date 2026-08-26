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

  describe("entry-point detection (SPEC.md §6 milestone 3)", () => {
    it("synthesizes a node for an inline Express route handler", () => {
      const { nodes, rawEntryPointHints } = parser.parseFile(
        "src/routes.ts",
        'app.get("/login", (req, res) => { res.send(loginUser(req.body)); });',
      );
      expect(nodes).toHaveLength(1);
      expect(nodes[0]).toMatchObject({ id: "src/routes.ts#get:/login", kind: "function", name: "get /login" });
      expect(rawEntryPointHints).toContainEqual({
        nodeId: "src/routes.ts#get:/login",
        kind: "http-route",
        detail: "get /login",
      });
    });

    it("records raw calls made from an inline route handler", () => {
      const { nodes, rawCalls } = parser.parseFile(
        "src/routes.ts",
        'app.post("/signup", (req) => { return createUser(req.body); });',
      );
      expect(rawCalls[nodes[0].id]).toEqual(["createUser"]);
    });

    it("emits a name-only hint for a named-reference route handler, with no synthetic node", () => {
      const { nodes, rawEntryPointHints } = parser.parseFile(
        "src/routes.ts",
        "function signupHandler(req) {}\napp.post('/signup', signupHandler);",
      );
      expect(nodes).toHaveLength(1); // only signupHandler itself, no synthetic node
      expect(rawEntryPointHints).toContainEqual({ nodeId: "signupHandler", kind: "http-route", detail: "post /signup" });
    });

    it("does not flag calls that aren't HTTP-route-shaped", () => {
      const { rawEntryPointHints } = parser.parseFile("src/util.ts", 'logger.get("x", "y");');
      // "get" is a known verb but the receiver isn't a route object; without a
      // stronger signal this milestone accepts the false positive risk (deterministic
      // pattern rules only) but still requires a string path + handler shape.
      expect(rawEntryPointHints).toHaveLength(0);
    });

    it("flags a top-level main() function", () => {
      const { nodes, rawEntryPointHints } = parser.parseFile("src/cli.ts", "function main() { run(); }");
      expect(rawEntryPointHints).toContainEqual({ nodeId: nodes[0].id, kind: "cli-main", detail: "main()" });
    });

    it("flags a function whose body references process.argv", () => {
      const { nodes, rawEntryPointHints } = parser.parseFile(
        "src/cli.ts",
        "function run() { const args = process.argv.slice(2); return args; }",
      );
      expect(rawEntryPointHints).toContainEqual({ nodeId: nodes[0].id, kind: "cli-arg-parser", detail: "process.argv" });
    });

    it("flags the function called inside a require.main === module guard", () => {
      const { rawEntryPointHints } = parser.parseFile(
        "src/cli.ts",
        "function main() {}\nif (require.main === module) { main(); }",
      );
      expect(rawEntryPointHints).toContainEqual({
        nodeId: "main",
        kind: "cli-main",
        detail: "require.main === module",
      });
    });

    it("does not flag a plain function with no entry-point signal", () => {
      const { rawEntryPointHints } = parser.parseFile("src/util.ts", "function add(a, b) { return a + b; }");
      expect(rawEntryPointHints).toHaveLength(0);
    });
  });

  describe("rawOrmCalls", () => {
    it("records a 3+ segment member-chain call as a receiver chain + method", () => {
      const { nodes, rawOrmCalls } = parser.parseFile(
        "src/db/users.ts",
        "function findUserByEmail(email) { return prisma.user.findUnique({ where: { email } }); }",
      );
      expect(rawOrmCalls).toEqual([
        { fromId: nodes[0].id, receiverChain: ["prisma", "user"], method: "findUnique" },
      ]);
    });

    it("does not record a plain 2-segment member call (obj.method())", () => {
      const { rawOrmCalls } = parser.parseFile("src/util.ts", "function f(arr) { return arr.map(x => x); }");
      expect(rawOrmCalls).toEqual([]);
    });

    it("does not record a bare identifier call", () => {
      const { rawOrmCalls } = parser.parseFile("src/util.ts", "function f() { return helper(); }");
      expect(rawOrmCalls).toEqual([]);
    });

    it("records calls found inside class methods, scoped to that method's node id", () => {
      // Matches collectCallNames' existing behavior for the same call sites: the
      // class's own Extracted.body is the whole class body (its methods are
      // descendants), so the class node also reports its methods' call sites — not
      // specific to ORM-call extraction.
      const source = `
        class UserRepo {
          get(id) { return prisma.user.findUnique({ where: { id } }); }
        }
      `;
      const { nodes, rawOrmCalls } = parser.parseFile("src/db/user-repo.ts", source);
      const methodNode = nodes.find((n) => n.id.endsWith(".get"))!;
      expect(rawOrmCalls).toContainEqual({
        fromId: methodNode.id,
        receiverChain: ["prisma", "user"],
        method: "findUnique",
      });
    });

    it("records calls found inside an inline Express route handler", () => {
      const source = `app.post("/users", (req, res) => { prisma.user.create({ data: req.body }); });`;
      const { rawOrmCalls } = parser.parseFile("src/routes/users.ts", source);
      expect(rawOrmCalls).toEqual([{ fromId: "src/routes/users.ts#post:/users", receiverChain: ["prisma", "user"], method: "create" }]);
    });

    it("flattens a longer chain, dropping only the trailing method as the ORM method", () => {
      const { rawOrmCalls } = parser.parseFile(
        "src/db/orders.ts",
        "function f() { return db.models.order.findMany(); }",
      );
      expect(rawOrmCalls).toEqual([
        { fromId: "src/db/orders.ts#f", receiverChain: ["db", "models", "order"], method: "findMany" },
      ]);
    });
  });
});
