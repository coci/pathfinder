---
description: Full analysis — scan, parse, detect flows, and describe. Optionally scoped to a path.
argument-hint: [path] [--auto-update]
---

Run the full Pathfinder pipeline against this project (or `$1` if given, for scoped
monorepo analysis, e.g. `/pathfinder src/frontend`):

1. `project-scanner` — discover files, detect languages/frameworks.
2. Deterministic parse (tree-sitter) — extract functions/classes/imports/call sites,
   build the raw structural graph.
3. `entry-point-detector` — find HTTP routes, CLI handlers, event listeners, `main()`
   equivalents.
4. `flow-tracer` — walk the call graph from entry points, decide which candidate chains
   are meaningful flows, name and describe them.
5. `step-describer` — write plain-English descriptions for touched nodes, skipping any
   node whose `sourceHash` hasn't changed since the last run.
6. `graph-reviewer` — validate referential integrity before writing to disk.
7. Write `.pf/graph.json` and `.pf/flows.json`.

If invoked with `--auto-update`, additionally install the post-commit hook
(`hooks/post-commit.sh`) so structural data stays fresh automatically — see
`SPEC.md` §4.6 for the `manual`/`auto` mode distinction, configured in `.pf/config.json`.

**Not implemented yet.** This command is a structural stub (SPEC.md §6, milestone 1).
The pipeline stages above land across milestones 2–6; until then this command should
explain what's missing rather than attempting the analysis.
