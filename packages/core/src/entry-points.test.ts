import { describe, expect, it } from "vitest";
import { buildGraph } from "./graph-builder.js";
import { resolveEntryPoints } from "./entry-points.js";
import { createTypeScriptParser } from "./languages/typescript.js";
import type { PathfinderConfig } from "./types.js";

const parser = createTypeScriptParser();

describe("resolveEntryPoints", () => {
  it("flags an inline Express route handler node", () => {
    const file = parser.parseFile(
      "src/routes.ts",
      'app.get("/login", (req, res) => { res.send(loginUser(req.body)); });',
    );
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    const node = graph.nodes.find((n) => n.id === "src/routes.ts#get:/login")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("http-route");
  });

  it("resolves a named-reference route handler to its existing declaration node", () => {
    const file = parser.parseFile(
      "src/routes.ts",
      "function signupHandler(req) { return req; }\napp.post('/signup', signupHandler);",
    );
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    const node = graph.nodes.find((n) => n.id === "src/routes.ts#signupHandler")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("http-route");
  });

  it("flags a main() function", () => {
    const file = parser.parseFile("src/cli.ts", "function main() { run(); }");
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    const node = graph.nodes.find((n) => n.id === "src/cli.ts#main")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("cli-main");
  });

  it("flags the function invoked in a require.main === module guard", () => {
    const file = parser.parseFile(
      "src/cli.ts",
      "function main() {}\nif (require.main === module) { main(); }",
    );
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    const node = graph.nodes.find((n) => n.id === "src/cli.ts#main")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("cli-main");
  });

  it("flags a process.argv-consuming function as cli-arg-parser", () => {
    const file = parser.parseFile("src/cli.ts", "function run() { return process.argv.slice(2); }");
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    const node = graph.nodes.find((n) => n.id === "src/cli.ts#run")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("cli-arg-parser");
  });

  it("does not flag unrelated nodes", () => {
    const file = parser.parseFile("src/util.ts", "function add(a, b) { return a + b; }");
    const graph = resolveEntryPoints(buildGraph([file]), [file]);
    expect(graph.nodes[0].isEntryPoint).toBeUndefined();
  });

  it("flags a config entryPointOverride even with no pattern match", () => {
    const file = parser.parseFile("src/util.ts", "function customEntry() {}");
    const config: PathfinderConfig = { language: "typescript", mode: "manual", entryPointOverrides: ["src/util.ts#customEntry"] };
    const graph = resolveEntryPoints(buildGraph([file]), [file], config);
    const node = graph.nodes.find((n) => n.id === "src/util.ts#customEntry")!;
    expect(node.isEntryPoint).toBe(true);
    expect(node.entryPointKind).toBe("override");
  });

  it("keeps the pattern-detected kind when a node is both pattern-matched and overridden", () => {
    const file = parser.parseFile("src/cli.ts", "function main() {}");
    const config: PathfinderConfig = { language: "typescript", mode: "manual", entryPointOverrides: ["src/cli.ts#main"] };
    const graph = resolveEntryPoints(buildGraph([file]), [file], config);
    const node = graph.nodes.find((n) => n.id === "src/cli.ts#main")!;
    expect(node.entryPointKind).toBe("cli-main");
  });
});
