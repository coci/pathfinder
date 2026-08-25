---
description: Full analysis — scan, parse, detect flows, and describe. Optionally scoped to a path.
argument-hint: [path] [--auto-update]
---

Run the full Pathfinder pipeline against this project (or `$1` if given and not
`--auto-update`, for scoped monorepo analysis, e.g. `/pathfinder src/frontend`).

## 1. Deterministic scan + diff

Run the CLI's `scan` subcommand — this covers file discovery, tree-sitter parsing, call
graph construction, rule-based entry-point detection, and (SPEC.md §4.5, §6 milestone 6)
diffing against the previous run in one deterministic pass (no LLM calls, SPEC.md §4.2):

```
node packages/cli/dist/index.js scan [path]
```

(Build first with `pnpm --filter @pathfinder/cli build` if `dist/` is stale or missing.)

This writes `.pf/graph.json`, `.pf/intermediate/candidate-flows.json`, a `.pf/flows.json`
that already has every unchanged/needs-review flow carried forward from the previous run,
and `.pf/diff-overlay.json` — read all of these; `diff-overlay.json` is what tells you
exactly what needs LLM attention this run:

- `changedNodeIds` / `addedNodeIds` — nodes step-describer must (re-)describe.
- `removedNodeIds` — informational; no node exists to describe, nothing to dispatch.
- `newFlows` — candidates with `status: "regenerate"` (brand new, or no longer matching
  any previous flow's step sequence): send the full candidate to flow-tracer for a fresh
  keep/name/describe judgment.
- `needsReviewFlows` — candidates with `status: "needs-review"` (structure unchanged, but
  touch a changed/added/removed node): send to flow-tracer too, but tell it the flow
  already exists with this name/description so it can choose to just refresh wording
  rather than re-deciding from scratch (SPEC.md §4.5 — don't necessarily regenerate the
  whole flow if only wording changed and structure didn't).
- Anything classified `unchanged` (not listed in either array, `unchangedFlowCount`
  reports the count) needs **no LLM call at all** — its previous flow is already sitting
  in `.pf/flows.json`, written by `scan` itself.

If `.pf/graph.json` has zero entry points, stop here and tell the user — there's nothing
for flow-tracer to work from (no routes/CLI handlers/`main()` detected).

If `changedNodeIds`, `addedNodeIds`, `needsReviewFlows`, and `newFlows` are all empty,
skip straight to step 5 — nothing changed since the last run, report that and stop; don't
invoke either agent or run `describe` for a no-op run.

## 2. step-describer — describe only what's dirty

Batch **only** `changedNodeIds` + `addedNodeIds` (id/kind/name/filePath only — the agent
reads source itself) into groups of ~20–30 nodes and dispatch each batch to the
`step-describer` agent (`agents/step-describer.md`) via the Task tool, run concurrently
where reasonable (mirror the file-analyzer batching convention, SPEC.md §4.3: up to ~5
concurrent batches). Collect each batch's JSON array output into one combined
`NodeSummary[]` list. Skip this step entirely if both arrays are empty.

## 3. flow-tracer — judge only what's new or touched

Dispatch `newFlows` and `needsReviewFlows` candidates (each entry's `candidate` field —
for `needsReviewFlows` also pass along `previousFlow` so the agent knows the existing
name/description it may keep) plus the node list for context, to the `flow-tracer` agent
(`agents/flow-tracer.md`) via the Task tool. Batch by candidate count the same way if the
combined list is large. Collect the combined `FlowJudgment[]` output — one entry per
input candidate, `keep: true` entries carrying `name`/`description`. Skip this step
entirely if both arrays are empty.

## 4. Merge and write

Write the combined output to a temp JSON file shaped:

```json
{ "nodeSummaries": [ ...from step 2... ], "flowJudgments": [ ...from step 3... ] }
```

(Use `{ "nodeSummaries": [], "flowJudgments": [] }` if one or both steps were skipped —
`describe` still needs to run once if the other had output.)

Then run the CLI's `describe` subcommand to merge it deterministically into
`.pf/graph.json` (sets each node's `summary`) and write `.pf/flows.json` (SPEC.md §4.2 —
merge/write stays deterministic, not another LLM call; a fresh judgment automatically
supersedes whatever `scan` already carried forward for that same candidate):

```
node packages/cli/dist/index.js describe [path] <temp-input.json>
```

Delete the temp input file afterward.

## 5. Report

Tell the user: node/edge/entry-point counts (from scan), how many nodes were actually
re-described vs. carried forward, how many flows were kept/discarded/carried-forward
unchanged, and the resulting flow names.

## Not yet implemented

- `graph-reviewer` (referential-integrity validation before writing) — milestone 6 in its
  own stub's numbering, not run yet; `describe` writes directly.
- `--auto-update` (installing `hooks/post-commit.sh` for the `manual`/`auto` mode split,
  SPEC.md §4.6) — milestone 10, not implemented. If `--auto-update` is passed, tell the
  user this flag isn't wired up yet rather than silently ignoring it.
- A discarded (`keep: false`) candidate has no previous-flow record to diff against, so
  it's always re-judged by flow-tracer on every run that still produces it as a
  candidate, even if nothing about it changed — SPEC.md's incremental-updates section
  doesn't call for tracking discard decisions, so this is expected, not a bug.
