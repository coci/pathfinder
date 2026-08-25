import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".pf", "build", ".next", "coverage"]);

export interface ScanOptions {
  extensions: string[];
}

// Recursive file discovery (SPEC.md §6 milestone 2). Returns paths relative to
// rootDir, posix-normalized so they match GraphNode.filePath / GraphNode.id
// conventions regardless of host OS.
export function scanProject(rootDir: string, options: ScanOptions): string[] {
  const results: string[] = [];

  function walk(dir: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        walk(fullPath);
      } else if (entry.isFile() && options.extensions.includes(path.extname(entry.name))) {
        results.push(path.relative(rootDir, fullPath).split(path.sep).join("/"));
      }
    }
  }

  walk(rootDir);
  return results.sort();
}
