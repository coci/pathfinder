#!/usr/bin/env node
// Standalone static server: serves the built @pathfinder/dashboard UI plus the target
// project's .pf/graph.json + .pf/flows.json read live off disk, no plugin install or
// API key required (SPEC.md §4.7, §6 milestone 11). Zero LLM/network calls — every
// response is either a static asset from @pathfinder/dashboard's own `dist/` build or a
// verbatim read of a file already sitting in the target project's .pf/ directory.
//
// Mirrors packages/dashboard/vite.config.ts's dev-only pfDataMiddleware exactly (same
// /api/graph.json + /api/flows.json URLs, same 404-if-missing behavior) so the same
// dashboard build/fetch code works unmodified whether it's running under `vite dev` or
// here. Run via `npx pathfinder-viewer [path/to/project]` (defaults to cwd).

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// @pathfinder/dashboard's built static assets — resolved relative to this package's
// own install location (works both inside the pnpm workspace and once packed/published,
// since @pathfinder/dashboard is a normal npm dependency of this package either way).
const dashboardDist = path.join(here, "..", "..", "dashboard", "dist");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function contentTypeFor(filePath: string): string {
  return MIME_TYPES[path.extname(filePath)] ?? "application/octet-stream";
}

function serveStaticAsset(res: http.ServerResponse, requestPath: string): void {
  // Strip query/hash and reject any resolved path that escapes dashboardDist (defends
  // against "../" traversal in a malformed request URL).
  const cleanPath = requestPath.split(/[?#]/)[0] ?? "/";
  const candidate = path.join(dashboardDist, decodeURIComponent(cleanPath));
  const resolved = path.normalize(candidate);
  if (!resolved.startsWith(dashboardDist)) {
    res.statusCode = 400;
    res.end("Bad request");
    return;
  }

  // A directory (including "/") or a missing file both fall back to index.html — this
  // is a client-side-routed single-page app, same as Vite's own dev server behavior.
  const filePath = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
    ? resolved
    : path.join(dashboardDist, "index.html");

  if (!fs.existsSync(filePath)) {
    res.statusCode = 404;
    res.end("Not found — is @pathfinder/dashboard built? Run 'pnpm --filter @pathfinder/dashboard build'.");
    return;
  }

  res.setHeader("Content-Type", contentTypeFor(filePath));
  res.end(fs.readFileSync(filePath));
}

function serveProjectData(res: http.ServerResponse, projectRoot: string, fileName: "graph.json" | "flows.json"): void {
  const filePath = path.join(projectRoot, ".pf", fileName);
  if (!fs.existsSync(filePath)) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader("Content-Type", "application/json");
  res.end(fs.readFileSync(filePath, "utf8"));
}

export function createViewerServer(projectRoot: string): http.Server {
  return http.createServer((req, res) => {
    const match = req.url?.match(/^\/api\/(graph|flows)\.json(?:[?#].*)?$/);
    if (match) {
      serveProjectData(res, projectRoot, `${match[1]}.json` as "graph.json" | "flows.json");
      return;
    }
    serveStaticAsset(res, req.url ?? "/");
  });
}

function main(): void {
  const args = process.argv.slice(2);
  const projectRoot = path.resolve(args[0] ?? ".");
  const port = Number(process.env.PORT ?? 4173);

  if (!fs.existsSync(dashboardDist) || !fs.existsSync(path.join(dashboardDist, "index.html"))) {
    console.error(
      `pathfinder-viewer: @pathfinder/dashboard isn't built (expected ${dashboardDist}/index.html). ` +
        "Run 'pnpm --filter @pathfinder/dashboard build' first.",
    );
    process.exitCode = 1;
    return;
  }

  const pfDir = path.join(projectRoot, ".pf");
  if (!fs.existsSync(path.join(pfDir, "graph.json"))) {
    console.error(
      `pathfinder-viewer: no .pf/graph.json found under ${projectRoot} — the dashboard will show sample data ` +
        "until you run /pathfinder there.",
    );
  }

  const server = createViewerServer(projectRoot);
  server.listen(port, () => {
    console.error(`pathfinder-viewer: serving ${projectRoot} at http://localhost:${port}`);
  });
}

// Guard against running main() when this module is imported (e.g. by index.test.ts)
// rather than executed directly as the CLI entry point.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
