---
description: Launch the interactive local dashboard reading .pf/graph.json and .pf/flows.json.
---

Start the Pathfinder dashboard: a local static server + frontend (`packages/dashboard`)
reading `.pf/graph.json` and `.pf/flows.json` directly off disk. Zero LLM calls at view
time. Primary view is the flow list; the structural graph is a secondary tab
(SPEC.md §4.7).

**Not implemented yet.** Structural stub (SPEC.md §6, milestone 1) — the dashboard UI
lands in milestone 7, wired to real pipeline output in milestone 8.
