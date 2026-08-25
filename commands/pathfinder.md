---
description: Full analysis — scan, parse, detect flows, and describe. Optionally scoped to a path.
argument-hint: [path] [--auto-update]
---

Run the full Pathfinder pipeline against this project (or `$1` if given and not
`--auto-update`, for scoped monorepo analysis, e.g. `/pathfinder src/frontend`).

## 1. Deterministic scan

Run the CLI's `scan` subcommand — this covers file discovery, tree-sitter parsing, call
graph construction, and rule-based entry-point detection in one deterministic pass
(no LLM calls, SPEC.md §4.2):

```
node packages/cli/dist/index.js scan [path]
```

(Build first with `pnpm --filter @pathfinder/cli build` if `dist/` is stale or missing.)

This writes `.pf/graph.json` and `.pf/intermediate/candidate-flows.json`. Read both.

If `.pf/graph.json` has zero entry points, stop here and tell the user — there's nothing
for flow-tracer to work from (no routes/CLI handlers/`main()` detected).

## 2. step-describer — describe every node

Every node in `.pf/graph.json` needs a `summary` (this milestone always describes every
node; skipping unchanged nodes via `sourceHash` diffing is milestone 6 — incremental
updates — not implemented yet, so treat every run as a full describe pass).

Batch the node list (id/kind/name/filePath only — the agent reads source itself) into
groups of ~20–30 nodes and dispatch each batch to the `step-describer` agent
(`agents/step-describer.md`) via the Task tool, run concurrently where reasonable
(mirror the file-analyzer batching convention, SPEC.md §4.3: up to ~5 concurrent
batches). Collect each batch's JSON array output into one combined `NodeSummary[]` list
covering every node in the graph.

## 3. flow-tracer — judge, name, and describe each candidate

Dispatch the full candidate list from `.pf/intermediate/candidate-flows.json`, along with
the node list for context, to the `flow-tracer` agent (`agents/flow-tracer.md`) via the
Task tool. Batch by candidate count the same way if the list is large. Collect the
combined `FlowJudgment[]` output — one entry per input candidate, `keep: true` entries
carrying `name`/`description`.

## 4. Merge and write

Write the combined output to a temp JSON file shaped:

```json
{ "nodeSummaries": [ ...from step 2... ], "flowJudgments": [ ...from step 3... ] }
```

Then run the CLI's `describe` subcommand to merge it deterministically into
`.pf/graph.json` (sets each node's `summary`) and write `.pf/flows.json` (SPEC.md §4.2 —
merge/write stays deterministic, not another LLM call):

```
node packages/cli/dist/index.js describe [path] <temp-input.json>
```

Delete the temp input file afterward.

## 5. Report

Tell the user: node/edge/entry-point counts (from scan), how many flows were kept vs.
discarded, and the resulting flow names.

## Not yet implemented

- `graph-reviewer` (referential-integrity validation before writing) — milestone 6, not
  run yet; `describe` writes directly.
- `--auto-update` (installing `hooks/post-commit.sh` for the `manual`/`auto` mode split,
  SPEC.md §4.6) — milestone 10, not implemented. If `--auto-update` is passed, tell the
  user this flag isn't wired up yet rather than silently ignoring it.
- Incremental/skip-unchanged describing (SPEC.md §4.5) — milestone 6. Every run currently
  re-describes every node.
