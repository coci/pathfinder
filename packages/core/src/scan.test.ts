import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scanProject } from "./scan.js";

describe("scanProject", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-scan-"));
    fs.mkdirSync(path.join(tmpDir, "src", "nested"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "node_modules", "dep"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "dist"), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "src", "a.ts"), "");
    fs.writeFileSync(path.join(tmpDir, "src", "nested", "b.tsx"), "");
    fs.writeFileSync(path.join(tmpDir, "src", "readme.md"), "");
    fs.writeFileSync(path.join(tmpDir, "node_modules", "dep", "index.ts"), "");
    fs.writeFileSync(path.join(tmpDir, "dist", "out.js"), "");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("finds files matching the given extensions, recursively", () => {
    const files = scanProject(tmpDir, { extensions: [".ts", ".tsx"] });
    expect(files).toEqual(["src/a.ts", "src/nested/b.tsx"]);
  });

  it("skips node_modules and dist", () => {
    const files = scanProject(tmpDir, { extensions: [".ts", ".tsx", ".js"] });
    expect(files.some((f) => f.includes("node_modules"))).toBe(false);
    expect(files.some((f) => f.includes("dist"))).toBe(false);
  });
});
