---
description: Trace or regenerate a single flow by name or entry point.
argument-hint: "<name or entry point>"
---

Re-trace and re-describe a single flow identified by `$1` (a flow name like
`"User Checkout"` or an entry-point node ID like `src/routes/auth.ts#postLogin`).

Runs `flow-tracer` and `step-describer` scoped to just the nodes reachable from that
entry point, then merges the result back into `.pf/flows.json` (and updates any touched
node summaries in `.pf/graph.json`) without re-running the full pipeline.

**Not implemented yet.** Structural stub (SPEC.md §6, milestone 1) — depends on the
deterministic core (milestone 2) and flow tracer (milestone 5).
