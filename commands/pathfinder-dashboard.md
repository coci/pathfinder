---
description: Launch the interactive local dashboard reading .pf/graph.json and .pf/flows.json.
---

Start the Pathfinder dashboard: a local Vite dev server + frontend (`packages/dashboard`)
reading `.pf/graph.json` and `.pf/flows.json` directly off disk via a dev-server
middleware (`vite.config.ts`). Zero LLM calls at view time. Primary view is the flow
list; the structural graph is a secondary tab (SPEC.md §4.7).

Run, from the project's own root (not the target project's):

```
PATHFINDER_PROJECT_ROOT=<target project's absolute path> pnpm --filter @pathfinder/dashboard dev
```

Omit `PATHFINDER_PROJECT_ROOT` to point at the current working directory. Then open the
printed local URL (default `http://localhost:5173`).

If the target project has no `.pf/graph.json` yet (no `/pathfinder` run), the dashboard
falls back to built-in sample data and shows a banner saying so — tell the user to run
`/pathfinder` first if they expected to see their own project's flows.

## Not yet implemented

- This launches the **dev server**, not a packaged standalone viewer — that's
  `pathfinder-viewer` (`npx pathfinder-viewer <path>`, SPEC.md §6 milestone 11), a
  separate zero-install static server for teammates without the plugin or a Node dev
  environment. Until then, launching the dashboard requires this repo's own `pnpm`
  workspace to be set up.
- `/pathfinder-export`'s static docs site (milestone 12) is a different, fully static
  output — not this dev server.
