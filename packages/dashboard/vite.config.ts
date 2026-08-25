import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// SPEC.md §6 milestone 8 ("wire dashboard to real pipeline output"): serves the target
// project's .pf/graph.json and .pf/flows.json off disk at fixed dev-server URLs, so
// App.tsx can fetch real pipeline output the same way it'll later fetch it from
// milestone 10/11's standalone pathfinder-viewer static server — same URLs, same fetch
// code, only the server behind them differs. Root dir is configurable via
// PATHFINDER_PROJECT_ROOT (set by `/pathfinder-dashboard`, SPEC.md §3) so the dashboard
// can point at any project, not just its own repo; defaults to cwd for local dev.
// Dev-only: this plugin does nothing in a production build (`vite build`), which is
// intentional — a built dashboard bundle has no Node process behind it to serve files
// from, matching the "no server-side code ships" constraint of milestone 11's static
// export/standalone viewer.
function pfDataMiddleware(): Plugin {
  const projectRoot = process.env.PATHFINDER_PROJECT_ROOT ?? process.cwd();

  return {
    name: "pathfinder-pf-data",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/^\/api\/(graph|flows)\.json$/);
        if (!match) return next();

        const filePath = path.join(projectRoot, ".pf", `${match[1]}.json`);
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end();
          return;
        }

        res.setHeader("Content-Type", "application/json");
        res.end(fs.readFileSync(filePath, "utf8"));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), pfDataMiddleware()],
});
