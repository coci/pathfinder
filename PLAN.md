# Pathfinder — Build Plan & Progress

This tracks progress against the milestone order in `SPEC.md` §6. Each milestone will be
checked off here as it's completed; do not jump ahead of the current milestone without
updating this file first.

## Milestone 1 — Scaffolding ✅ Done

`.claude-plugin/plugin.json`, folder structure, empty command/agent stub files.

- [x] pnpm workspace (`pnpm-workspace.yaml`, root `package.json`, root `tsconfig.json`)
- [x] Workspace packages created:
  - [x] `packages/core/` — shared types (`Graph`, `Flow`, `PathfinderConfig`, etc. per
        `SPEC.md` §4.4), a language-pluggable `LanguageParser` interface stub, and a
        `.pf/config.json` default shape. No parsing logic yet (by design).
  - [x] `packages/cli/` — Node CLI stub (`pathfinder <scan|diff|describe|export>`),
        exits non-zero with "not implemented" until milestone 2+.
  - [x] `packages/dashboard/` — Vite + React app stub, builds and runs, placeholder
        `<App>` pointing at milestone 7 for the real flow-list/graph UI.
  - [x] `packages/viewer/` — `pathfinder-viewer` package stub for the standalone
        `npx` viewer (milestone 10).
- [x] `.claude-plugin/plugin.json` — plugin manifest (name, description, author),
      following the convention observed in installed reference plugins
      (`code-modernization`, `ralph-loop`) under
      `~/.claude/plugins/marketplaces/claude-plugins-official/`.
- [x] `commands/` — stub markdown files for all six slash commands in `SPEC.md` §3:
      `pathfinder.md`, `pathfinder-flow.md`, `pathfinder-dashboard.md`,
      `pathfinder-explain.md`, `pathfinder-export.md` (the `--auto-update` flag is
      documented as an argument on `/pathfinder`, not a separate command).
- [x] `agents/` — stub markdown files for all six pipeline agents in `SPEC.md` §4.3:
      `project-scanner.md`, `file-analyzer.md`, `entry-point-detector.md`,
      `flow-tracer.md`, `step-describer.md`, `graph-reviewer.md`.
- [x] `hooks/post-commit.sh` — stub git post-commit hook (installed by
      `/pathfinder --auto-update`); documents the `manual`/`auto` mode split from
      `SPEC.md` §4.6 but does no real work yet.
- [x] `.pf/config.json` — default config shape (`language`, `scopedPaths`,
      `entryPointOverrides`, `mode`), matching `packages/core`'s `PathfinderConfig` type.
- [x] `.gitignore` — `node_modules/`, `dist/`, `.pf/intermediate/`,
      `.pf/diff-overlay.json`.
- [x] `CLAUDE.md` — repo-level guidance for future Claude Code sessions.
- [x] Verified: `pnpm install`, `pnpm -r build`, and `pnpm -r test` all succeed cleanly
      across all four packages.

### Notes / deviations from the original milestone-1 plan

- pnpm was not preinstalled and this Node build has no `corepack`; installed pnpm via
  `brew install pnpm` (user's choice) rather than `npm install -g pnpm`.
- Added `@types/node` to `packages/core`, `packages/cli`, `packages/viewer` (and set
  `types: []` on the dashboard's browser-targeting tsconfig) — needed for the CLI/core
  stubs to compile against `process`/Node globals; not called out explicitly in the
  original plan but required for step 4 (minimal validation) to actually pass.
- Added `composite: true` to `packages/core/tsconfig.json` so `packages/cli`'s TS
  project reference to it resolves.
- Added `--passWithNoTests` to every package's `test` script since vitest exits
  non-zero on zero test files by default, which would otherwise make `pnpm -r test`
  fail before any real tests exist. Remove this flag from a package once it has real
  tests, so an accidentally-empty test suite starts failing loudly again.

## Milestone 2 — Deterministic core ✅ Done

Tree-sitter parsing for TypeScript/JavaScript → raw `graph.json` with nodes/edges, no
descriptions, no flows yet. No LLM calls anywhere in this milestone (`SPEC.md` §4.2).

- [x] `packages/core/src/languages/typescript.ts` — `LanguageParser` implementation
      using `tree-sitter` + `tree-sitter-typescript` + `tree-sitter-javascript`.
      Extracts top-level `function` declarations, `class` declarations (with their
      `method`s, disambiguated as `<file>#ClassName.methodName`), and `const`/`let`
      bindings whose initializer is an arrow/function expression (`kind: "function"`).
      Computes `sourceHash` as a truncated sha256 of each node's own source text
      (`node:crypto`, no new dependency). Also extracts raw (unresolved) call names
      per node and raw import bindings per file — both consumed only by the graph
      builder, not part of the public `GraphNode` shape.
- [x] `packages/core/src/graph-builder.ts` — deterministic second pass: resolves
      same-file calls directly and cross-file calls via each file's import bindings
      (named, default, and namespace-aware — bare/external package specifiers and
      dynamic calls are silently dropped, not every call site becomes an edge).
      Backfills `GraphNode.calls`/`calledBy` and assembles the final `Graph` object
      per `SPEC.md` §4.4. `layer`/`summary` are left unset (milestone 3/5 concerns).
- [x] `packages/core/src/scan.ts` — recursive file discovery (`scanProject`), skips
      `node_modules`/`dist`/`.git`/`.pf`/etc. and dotfiles, returns POSIX-relative
      paths regardless of host OS.
- [x] `packages/core/src/parser.ts` — `getParser("typescript")` now returns the real
      parser instead of throwing; `ParsedFile` extended with `filePath`, `rawCalls`,
      `imports`, `defaultExportId` (all consumed by the graph builder).
- [x] `packages/cli/src/index.ts` — `scan` subcommand implemented: scans a target dir
      (default cwd), parses every matched file, builds the graph, writes
      `.pf/graph.json`. `diff`/`describe`/`export` remain stubs (out of scope).
- [x] Unit tests (vitest, `packages/core`): 15 tests across
      `languages/typescript.test.ts` (function/class/method/arrow-const extraction,
      node ID scheme, raw call/import extraction, sourceHash stability),
      `graph-builder.test.ts` (same-file resolution, cross-file named/default-import
      resolution, external calls dropped, method names not resolved as bare
      identifiers), and `scan.test.ts` (recursive discovery, skip-dirs). All passing.
- [x] End-to-end smoke test (dogfooding, per `SPEC.md` §6 milestone 2 instruction):
      ran `pathfinder scan` against `packages/core`'s own source (11 nodes, 7 edges
      from 10 files) and hand-verified the resulting call graph was accurate.
- [x] Determinism check: two independent scans of identical source produced
      byte-identical `graph.json` output (excluding the `generatedAt` timestamp).

### Notes / deviations from the original milestone-2 plan

- Spiked `tree-sitter` + `tree-sitter-typescript` locally before committing to the
  plan — installs via prebuilt native binaries on this machine (arm64 macOS, Node 25),
  no compile step needed.
- `pnpm-workspace.yaml`'s `allowBuilds` needed `tree-sitter`/`tree-sitter-javascript`/
  `tree-sitter-typescript` set to `true` (the interactive `pnpm approve-builds` prompt
  can't be driven non-interactively and defaulted everything to `false`); in practice
  the prebuilt binaries load fine either way since the postinstall script is only a
  from-source fallback, but leaving builds disallowed would be a foot-gun on a
  machine without prebuilts available.
- Discovered mid-implementation that default-export resolution needed an explicit
  `defaultExportId` on `ParsedFile` (tree-sitter's `export_statement` node marks
  `default` as an unnamed child, only visible via `.children`, not `.namedChildren`)
  — not anticipated in the original design section, added once the cross-file
  default-import test caught it.
- Method calls are intentionally *not* resolvable as bare identifiers (calling
  `render()` unqualified inside another top-level function will never resolve to
  `Widget.render` — only `obj.render()` member-call syntax resolves, and only via
  same-file/import name matching, not real type-aware call resolution). This is a
  known limitation of the identifier-name-matching approach and is fine for
  milestone 2's scope; a smarter resolver is not planned unless flow quality in
  later milestones demands it.
- `packages/core`'s scratch `.pf/graph.json` from the smoke test was deleted after
  verification — it's dogfooding output, not meant to be committed for this repo.

## Milestone 3 — Entry-point detection ✅ Done

Rule-based detector for TS/JS entry-point patterns (deterministic only — SPEC.md §4.2
reserves the LLM fallback for ambiguous/custom patterns for milestone 5).

- [x] `packages/core/src/languages/typescript.ts` extended with:
      - **Inline HTTP-handler extraction** — `<receiver>.<get|post|put|delete|patch|all|use>(path, handler)`
        anywhere in the file; an inline arrow/function-expression handler is synthesized
        into a graph node (`<file>#<verb>:<path>` id scheme, e.g.
        `src/routes.ts#get:/login`) since milestone 2's extractor only captured named
        top-level declarations. A named-reference handler emits a hint pointing at the
        existing declaration instead of a new node.
      - **`main()` convention** — a top-level function literally named `main`.
      - **`require.main === module` guard** — flags the function called inside a Node
        CommonJS main-module check.
      - **`process.argv` heuristic** — a top-level function whose own body references
        `process.argv` directly (narrow and literal, not a general CLI-framework
        detector).
- [x] `packages/core/src/entry-points.ts` (new) — `resolveEntryPoints(graph, parsedFiles, config?)`:
      resolves each file's raw hints (same-file identifier resolution for named-reference
      handlers, mirroring `graph-builder.ts`'s same-file call resolution), applies
      `PathfinderConfig.entryPointOverrides` as `kind: "override"` entries (dedup:
      pattern-detected kind wins if both apply), and sets `isEntryPoint`/`entryPointKind`
      directly on the matching `GraphNode`s — no new file format, entry points live in
      `graph.json` alongside everything else.
- [x] `packages/core/src/types.ts` — `GraphNode` extended with `isEntryPoint?: boolean`,
      `entryPointKind?: EntryPointKind` (`"http-route" | "cli-main" | "cli-arg-parser" | "override"`).
- [x] `packages/core/src/parser.ts` — `RawEntryPointHint` type; `ParsedFile` extended
      with `rawEntryPointHints`.
- [x] `packages/cli/src/index.ts` — `runScan` now loads `.pf/config.json` if present
      (falls back to `DEFAULT_CONFIG`, no config file required) and calls
      `resolveEntryPoints` after `buildGraph`; logs an entry-point count alongside the
      existing node/edge counts.
- [x] Tests: 8 new cases in `languages/typescript.test.ts` (inline handler synthesis,
      named-reference hint emission, false-positive rejection for non-route calls,
      `main()`, `process.argv`, `require.main` guard, no-signal case) + 8 new cases in
      `entry-points.test.ts` (each pattern end-to-end through `resolveEntryPoints`,
      config overrides, dedup behavior). 31/31 tests passing across `packages/core`.
- [x] End-to-end smoke test: hand-written 3-file Express-style fixture (inline route
      handler, named-reference route handler, `main()` + `require.main` guard) — scan
      correctly flagged all 3 real entry points with the right `entryPointKind`, and the
      inline handler's own outbound call (`loginUser`) resolved as a real graph edge,
      proving synthesized nodes participate in `graph-builder.ts` resolution normally.
- [x] Regression check: re-ran the milestone-2 dogfood scan (`packages/core` itself) —
      0 entry points flagged, correct (no routes/CLI code in that package).

### Notes / deviations from the original milestone-3 plan

- Confirmed mid-investigation (before writing any code) that milestone 2's parser
  produced **zero nodes** for the single most common Express pattern — an inline arrow
  function passed directly as a route handler. Surfaced this to the user before
  proceeding; they chose to extend the parser now (see "Key gap discovered" in the
  approved plan) rather than deferring inline-handler support, so this milestone touches
  `languages/typescript.ts`'s extraction logic, not just new additive files.
- Caught and fixed a `Set.includes()` bug (should be `.has()`) in the first draft of the
  HTTP-route handler-argument matching, before it was ever committed — TypeScript strict
  mode would have caught it at build time regardless.
- The `main()` name check and `process.argv` check both run against the same node in
  `collectDeclarationEntryPointHints`, with `main()` naming taking priority (first match
  wins in `resolveEntryPoints`) — verified via the fixture, where `src/cli.ts#main`
  (which also references `process.argv`) is correctly flagged `cli-main`, not
  `cli-arg-parser`.
- Middleware chains (`app.use(cors(), helmer(), handler)`) are not given per-middleware
  entry-point flags in this milestone — only the last handler-shaped argument is treated
  as "the" entry point, per the scope decided during planning.

## Milestone 4 — Flow tracing (deterministic half) ✅ Done

Graph walk from entry points → candidate step sequences, no LLM involved yet.

- [x] `packages/core/src/flow-tracer.ts` (new) — `traceFlows(graph, options?)`: DFS from
      every `isEntryPoint` node, following `calls` edges, emitting one `CandidateFlow`
      (`{ entryPoint, steps: string[] }`) per root-to-leaf traversal. A path terminates
      when the current node has no further (resolvable) outgoing calls, when the next
      call would revisit a node already on the current path (direct/mutual recursion —
      tracked via a per-path `visited` set, not a graph-global one, so the same node can
      legitimately appear in sibling branches), or at a `maxDepth` safety cap (default
      50). `CandidateFlow` is deliberately not `Flow` — no `id`/`name`/`description`,
      since judging/naming/describing a candidate is milestone 5's LLM job (`SPEC.md`
      §4.2); this milestone only proves the walk produces sensible chains.
- [x] `packages/core/src/index.ts` — exports `flow-tracer.js`.
- [x] `packages/cli/src/index.ts` — `runScan` now also calls `traceFlows(graph)` after
      entry-point resolution and writes the result to
      `.pf/intermediate/candidate-flows.json` (local scratch, already gitignored per
      `SPEC.md` §3) purely so this milestone's output is inspectable; `trace` was
      deliberately *not* added as a new CLI subcommand since `SPEC.md` §3 fixes the
      subcommand list at `scan|diff|describe|export` and candidate flows aren't a
      user-facing artifact until `flows.json` exists in milestone 5.
- [x] Tests: 9 new cases in `flow-tracer.test.ts` — linear chain, branching (multiple
      candidates per entry point when a node calls >1 function), direct recursion,
      mutual recursion, entry point with no calls, multiple independent entry points,
      dangling/unresolved call IDs ignored, no-entry-points graph, custom `maxDepth`
      cap. 40/40 tests passing across `packages/core`.
- [x] End-to-end smoke test: hand-written 4-file Express-style fixture
      (`post:/login` → `loginUser` → `findUserByEmail` / `issueToken`) — `pathfinder
      scan` traced 2 candidate flows from the 1 entry point, one per sibling call inside
      `loginUser`, matching the actual (non-nested, sequential-sibling-call) shape of the
      call graph — confirmed this is correct given the graph can't distinguish
      "sequential calls" from "branching calls" without control-flow analysis, which is
      out of scope.
- [x] Regression check: re-ran the milestone-2/3 dogfood scan (`packages/core` itself) —
      0 entry points, 0 candidate flows, consistent with milestone 3's regression result.

### Notes / deviations from the original milestone-4 plan

- Cycle detection uses a *per-path* visited set (cloned on each branch), not one shared
  set across the whole DFS — necessary so that a node reachable via two different
  sibling branches from the same ancestor isn't incorrectly treated as already visited
  in a branch it was never actually on.
- No flow deduplication beyond what the per-path visited-set/maxDepth guards already
  provide — a diamond-shaped call graph (two different paths converging on the same
  downstream node) legitimately produces two candidates sharing a common suffix; SPEC.md
  doesn't ask for path-merging and milestone 5's LLM filtering is the intended place to
  collapse or discard uninteresting candidates.

## Milestone 5 — LLM integration ✅ Done

Wire up `flow-tracer` and `step-describer` as real Claude Code agents.

- [x] Resolved an open design question before implementing: `agents/*.md` subagents run
      inside an interactive Claude Code session (via the Task tool), not headlessly from
      the `pathfinder` Node CLI — there's no agent runtime/API key in that process. User
      chose "slash command drives agents": `/pathfinder`'s command markdown orchestrates
      `pathfinder scan` (deterministic CLI) → dispatches `step-describer`/`flow-tracer`
      as real Task-tool subagent calls from within the command's own conversation →
      merges their JSON output back via a new deterministic `pathfinder describe` CLI
      subcommand. A raw-Anthropic-API-key headless mode was explicitly rejected as
      out of scope for this milestone (that's closer to §4.6's `auto` mode, milestone 10).
- [x] `packages/core/src/flows.ts` (new) — the deterministic merge/write half (SPEC.md
      §4.2): `applyNodeSummaries(graph, NodeSummary[])` sets `GraphNode.summary` per id
      (unknown ids silently ignored — referential-integrity enforcement is
      graph-reviewer's job, milestone 6, not this merge step's); `buildFlows(FlowJudgment[])`
      assembles the final `Flows` object from flow-tracer's per-candidate keep/name/description
      verdicts, discarding `keep: false` candidates, slugifying kept names into `flow-<slug>`
      ids with numeric-suffix dedup on collision, and converting each candidate's fixed
      `steps: string[]` into `FlowStep[]` (`{ nodeId, order }`, 1-indexed).
- [x] `packages/core/src/index.ts` — exports `flows.js`.
- [x] `packages/cli/src/index.ts` — new `describe` subcommand (already in SPEC.md §3's
      fixed `scan|diff|describe|export` subcommand list): `pathfinder describe [path]
      <input.json>` reads `.pf/graph.json` + an input file shaped
      `{ nodeSummaries: NodeSummary[], flowJudgments: FlowJudgment[] }` (produced by the
      orchestrating command conversation, not this CLI), merges via
      `applyNodeSummaries`/`buildFlows`, and writes the updated `.pf/graph.json` plus a
      new `.pf/flows.json`. Errors cleanly (exit 1, no stack trace) on a missing input-path
      arg or a missing `.pf/graph.json` (tells the user to run `scan` first).
- [x] `agents/step-describer.md` — real prompt (was a stub): given a batch of
      id/kind/name/filePath (no source text — reads it itself via `Read`/`Grep`), writes
      one plain-English sentence per node, outputs a JSON array
      `[{ nodeId, summary }]`. Every run currently describes every node (no
      sourceHash-diffing skip logic yet — that's milestone 6, called out explicitly in
      the prompt so a future skip-unchanged pass has an obvious place to plug in).
- [x] `agents/flow-tracer.md` — real prompt (was a stub): given the full node list plus
      milestone 4's candidate flows, judges keep/discard per candidate (discard trivial/
      pass-through/duplicate-subset chains), names kept candidates in Title Case, writes
      a 1–2 sentence flow-level description, outputs a JSON array of
      `{ candidate, keep, name?, description? }` echoing each input candidate back
      unchanged (the agent never edits the deterministic step sequence, only judges it).
- [x] `commands/pathfinder.md` — rewritten from the milestone-1 stub into real
      orchestration instructions: run `scan`, batch nodes/candidates to
      `step-describer`/`flow-tracer` via Task (mirroring file-analyzer's ~20–30-per-batch,
      up to ~5-concurrent convention from SPEC.md §4.3), merge results into a temp JSON
      file, run `describe`, report counts, delete the temp file. Explicitly documents what's
      still NOT implemented (`graph-reviewer` validation, `--auto-update` hook install,
      incremental skip-unchanged) so the command doesn't silently pretend those work.
- [x] Tests: 6 new cases in `flows.test.ts` (summary application incl. unknown-id
      no-op, kept-candidate Flow assembly with correct step ordering, discarded
      candidates dropped, slug collision dedup, throws on a kept-but-incomplete
      judgment). 46/46 tests passing across `packages/core`.
- [x] End-to-end smoke test: hand-written 4-file Express fixture (same shape as
      milestone 4's) — ran real `pathfinder scan`, hand-authored a `describe-input.json`
      in the exact shape the agent prompts specify (one flow kept, one discarded, all 4
      nodes summarized), ran real `pathfinder describe`, and verified `.pf/graph.json`
      got correct per-node summaries and `.pf/flows.json` got exactly one flow
      (`flow-user-login`) with properly ordered steps and the discarded candidate absent
      — proving the CLI merge half of the pipeline is correct independent of actually
      invoking the agents (which requires a live interactive session this milestone's
      implementation pass doesn't have).
- [x] Verified `describe`'s error paths: missing `<input.json>` arg and missing
      `.pf/graph.json` (no prior `scan`) both exit 1 with a clear message, no stack trace.

### Notes / deviations from the original milestone-5 plan

- The agent prompts (`flow-tracer.md`, `step-describer.md`) and the orchestrating
  `commands/pathfinder.md` could not be exercised as real Task-tool subagent invocations
  during this implementation pass — that only happens inside a live `/pathfinder`
  session. The smoke test instead hand-authored the exact JSON shape the prompts
  instruct the agents to produce and fed it through the real (deterministic, testable)
  `describe` CLI merge step. Actually running `/pathfinder` against a real project is
  worth doing as a follow-up sanity check before trusting the prompts' output quality.
- `describe` takes its merge input from a file path rather than stdin — chosen so the
  orchestrating command can write one temp file after collecting all agent batches
  rather than needing to stream/concatenate stdin across multiple Task calls.
- `graph-reviewer` (referential-integrity validation) was deliberately left as a stub —
  its own SPEC.md §6 milestone number is 6, and `describe` writes directly without it,
  matching the stub file's own milestone-6 annotation rather than pulling that work
  forward.

## Milestone 6 — Incremental updates ✅ Done

Source hashing, diffing, skip-unchanged logic.

- [x] Resolved an open design question before implementing: SPEC.md §4.5 says "re-parse
      changed files only," but `buildGraph()` needs every file's `ParsedFile` to resolve
      cross-file call edges (import resolution scans the whole project), so a literal
      partial re-parse would need its own `ParsedFile` cache with invalidation. User
      chose to keep `scan` always doing a full re-parse/rebuild (tree-sitter is cheap;
      not the actual cost driver) and to put all the skip-logic on the LLM half instead —
      matching §4.5's actual stated goal ("only send changed nodes to step-describer").
- [x] `packages/core/src/diff.ts` (new):
      - `diffGraphs(previous: Graph | undefined, next: Graph): GraphDiff` — compares
        `sourceHash` per node id between two graphs, returning `changedNodeIds` /
        `addedNodeIds` / `removedNodeIds`. `previous: undefined` (first-ever run) makes
        every node count as added, preserving pre-milestone-6 "describe everything"
        behavior with no special-casing at the call site.
      - `carryForwardSummaries(previous, next, diff)` — copies `.summary` onto `next`'s
        nodes for anything not in `changedNodeIds`/`addedNodeIds`, so only actually-dirty
        nodes ever need `step-describer`.
      - `diffFlows(previousFlows, candidates, graphDiff)` — classifies each fresh
        `CandidateFlow` against the previous run's kept `Flow`s by comparing step
        sequences: exact match + no touched node → `"unchanged"` (skip flow-tracer
        entirely); exact match but touches a changed/added/removed node → `"needs-review"`
        (flow-tracer may just refresh wording, per SPEC.md §4.5, rather than re-deciding
        from scratch); no structural match at all (new candidate, or restructured) →
        `"regenerate"` (full judgment, same as a first-ever run).
- [x] `packages/core/src/flows.ts` — `buildFlows(judgments, carryForward?)` extended
      with an optional `carryForward: Flow[]` parameter: previous flows to include as-is,
      *unless* a judgment's candidate step sequence matches one (a judgment — kept with
      fresh wording, or discarded — always supersedes the carried-forward version it was
      judged against, whether or not flow-tracer was actually asked to reconsider that
      exact candidate). Carried-forward ids are reserved before assigning new-judgment
      ids, so a fresh judgment reclaims its old flow's id rather than colliding into a
      `-2` suffix.
- [x] `packages/core/src/index.ts` — exports `diff.js`.
- [x] `packages/cli/src/index.ts`:
      - `runScan` now loads the previous `.pf/graph.json`/`.pf/flows.json` if present,
        runs `diffGraphs`/`carryForwardSummaries`/`diffFlows`, writes `.pf/flows.json`
        itself with unchanged/needs-review flows already carried forward (so a run that
        touches nothing produces a fully-valid `flows.json` with zero LLM calls), and
        writes the new `.pf/diff-overlay.json` (SPEC.md §3's already-named, already-
        gitignored scratch file) summarizing exactly what needs LLM attention:
        `changedNodeIds`/`addedNodeIds`/`removedNodeIds`, `unchangedFlowCount`, and the
        full `needsReviewFlows`/`newFlows` entries (each carrying its `candidate` and,
        for needs-review, the `previousFlow` being reconsidered).
      - `runDescribe` now reads the `.pf/flows.json` `scan` already wrote and passes its
        flows as `buildFlows`'s `carryForward` argument, so a `describe` call only
        carrying judgments for the dirty subset still produces a complete `flows.json`
        rather than dropping every flow nothing was said about.
- [x] `commands/pathfinder.md` — rewritten to read `.pf/diff-overlay.json` and dispatch
      only `changedNodeIds`/`addedNodeIds` to `step-describer` and only
      `newFlows`/`needsReviewFlows` candidates to `flow-tracer` (passing `previousFlow`
      along for needs-review so the agent can choose to just refresh wording); skips
      both agents and `describe` entirely when the overlay shows nothing dirty. Notes
      that a discarded (`keep: false`) candidate has no previous-flow record to diff
      against, so it's re-judged every run it still appears in — expected, since
      SPEC.md's incremental-updates section doesn't call for tracking discard decisions.
- [x] Tests: 12 new cases in `diff.test.ts` (`diffGraphs` first-run/changed/unchanged/
      added/removed; `carryForwardSummaries` carries-forward/drops-on-change/drops-on-add;
      `diffFlows` all three statuses plus the no-previous-flows case) + 3 new cases in
      `flows.test.ts` (carry-forward included untouched, judgment supersedes a
      carried-forward flow reclaiming its id, discard judgment drops a carried-forward
      flow). 61/61 tests passing across `packages/core`.
- [x] End-to-end smoke test against a real CLI (not just unit tests), 4-file Express
      fixture (same shape as milestones 4–5's): first `scan` → `describe` (1 flow kept,
      1 discarded, matching milestone 5's smoke test); edited one file
      (`db.ts#findUserByEmail`, added a `console.log`); second `scan` correctly reported
      only 1 node needing `step-describer` and classified the touching candidate
      `needs-review` while carrying its previous (now-stale-worded) flow forward into
      `flows.json` untouched; `describe` with a fresh judgment for just that candidate
      correctly overwrote the stale description while reusing the same flow id; a third
      `scan` with **no** file changes correctly reported 0 dirty nodes and 1 `unchanged`
      flow, with `flows.json` already complete and correct with zero LLM calls needed.

### Notes / deviations from the original milestone-6 plan

- A discarded candidate (flow-tracer said `keep: false`) has no persisted record in
  `flows.json` to diff future runs against, so `diffFlows` always classifies it
  `"regenerate"` again next time it's produced as a candidate — verified in the smoke
  test (the `issueToken` branch stayed `"regenerate"` across all three scans). This
  means discarded candidates are the one case not actually skippable yet; not fixing it
  since SPEC.md §4.5 only asks for skip-logic around kept nodes/flows, not discard
  memoization.
- `.pf/diff-overlay.json` intentionally duplicates each `FlowDiffEntry`'s full
  `candidate`/`previousFlow` rather than just node-id lists, so the orchestrating
  command (and, transitively, the agents it dispatches to) never has to re-cross-
  reference `.pf/intermediate/candidate-flows.json` or the old `flows.json` to reconstruct
  what changed — everything needed to act is already inline in the overlay.

## Milestone 7 — Dashboard MVP ✅ Done

Flow list + step view reading a static fixture (before wiring to the real pipeline).

- [x] `packages/dashboard/package.json` — added `@pathfinder/core` as a workspace
      dependency so the UI reuses `Flow`/`GraphNode`/`Graph`/`Flows` types rather than
      redefining them; confirmed at build time this pulls in no bundling cost beyond the
      types themselves (Vite/esbuild elides type-only imports).
- [x] `packages/dashboard/src/fixtures/sample-data.ts` (new) — static fixture
      (`sampleGraph`/`sampleFlows`) matching SPEC.md §4.4's own login-flow example, plus
      a second "Checkout" flow and a lone `cli-main` entry point with no flow, so the
      list/detail/panel views have enough variety to actually exercise (multiple flows,
      multi-hop steps, layers, an entry point that isn't part of any kept flow).
- [x] `packages/dashboard/src/components/FlowList.tsx` (new) — primary-view sidebar,
      lists flows by name, click to select.
- [x] `packages/dashboard/src/components/FlowSteps.tsx` (new) — horizontal step-by-step
      diagram for the selected flow (step 1 → step 2 → ... → step N), each card showing
      function/class name + file path, click to open the side panel.
- [x] `packages/dashboard/src/components/StepPanel.tsx` (new) — side panel opened by a
      step click: plain-English summary, file location, layer, and calls/called-by
      lists. SPEC.md §4.7 describes calls/called-by as "quick links... in the structural
      graph" — rendered as plain labels for now since that graph view doesn't exist
      until milestone 8; wiring them into real navigable links is that milestone's job,
      not this one's.
- [x] `packages/dashboard/src/App.tsx` — rewritten from the milestone-1 stub into real
      layout: header, `FlowList` sidebar, main area (flow name + description + steps),
      conditional `StepPanel`. Local `useState` for selected flow/step; switching flows
      resets the selected step so the panel doesn't show a step from the previous flow.
- [x] `packages/dashboard/src/app.css` (new) + import in `main.tsx` — basic responsive
      three-column layout with light/dark support via `prefers-color-scheme` (no design
      system existed yet to reuse; kept deliberately plain/utilitarian since visual
      polish isn't this milestone's goal).
- [x] Verified in a real browser (not just `vite build`), per this repo's CLAUDE.md
      instruction to test UI changes visually: ran `vite dev`, navigated via
      claude-in-chrome, confirmed the User Login flow renders with correct step
      cards/arrows, clicking a step opens the panel with correct summary/layer/calls/
      called-by, clicking "Checkout" in the sidebar switches flows and correctly clears
      the previously-selected step, and the console shows no errors on load.
- [x] `pnpm -r build` and `pnpm -r test` both pass across all 5 packages (61 core tests
      unaffected; dashboard has no unit tests yet — `--passWithNoTests`, consistent with
      every other package before it has real test coverage).

### Notes / deviations from the original milestone-7 plan

- No React Flow/Cytoscape dependency added yet — SPEC.md §4.7 suggests it for the
  *structural graph* secondary view specifically (milestone 8), and the flow step
  diagram here is a simple horizontal flex layout, not a pannable/zoomable graph, so
  pulling in a graph-rendering library now would be unused weight until milestone 8
  actually needs it.
- Callers/callees in the step panel are static text, not links, since there's nowhere
  for them to navigate to yet (no structural graph view, no per-node deep-link route) —
  explicitly called out as milestone 8 scope in a code comment rather than left
  unexplained.

## Milestone 8 — Wire dashboard to real pipeline output ✅ Done

Plus the structural graph secondary view.

- [x] Resolved an open design question before implementing: the *real* read-only static
      file server described in SPEC.md §4.7 ("no server-side code ships") is explicitly
      milestone 10/11 scope (`packages/viewer`'s own stub cites milestone 10; PLAN.md
      calls it milestone 11) — building it now would mean redoing this milestone's data
      layer twice. User chose to keep using the existing Vite dev server for this
      milestone: a dev-only middleware serves real `.pf/*.json` off disk at fixed URLs
      (`/api/graph.json`, `/api/flows.json`) that the app fetches — the same URLs and
      fetch code will keep working unchanged once milestone 10/11's standalone server
      serves the same static files from a different process behind the same paths.
- [x] `packages/dashboard/vite.config.ts` — new `pfDataMiddleware()` dev-server plugin:
      serves `.pf/graph.json`/`.pf/flows.json` from a configurable project root
      (`PATHFINDER_PROJECT_ROOT` env var, defaults to cwd) at `/api/graph.json` /
      `/api/flows.json`; 404s if the file doesn't exist yet (no `/pathfinder` run).
      Dev-only by design — does nothing in `vite build`, matching the "no server-side
      code ships" constraint a production dashboard bundle must satisfy.
- [x] `packages/dashboard/src/useGraphData.ts` (new) — fetches both endpoints on mount,
      falls back to the milestone-7 static fixture on a 404 or network/parse error
      (dashboard opened against a project with no `.pf/` yet, or a standalone production
      build with no dev-server middleware behind it) rather than showing an error state.
      Returns `isFixture` so the UI can tell the user they're looking at sample data.
- [x] `packages/dashboard/src/components/StructuralGraph.tsx` (new) — secondary view
      (SPEC.md §4.7): full call graph via **React Flow** (`reactflow` + `@dagrejs/dagre`
      for auto-layout, added as new dependencies), pannable/zoomable (React Flow
      defaults), a search box that dims non-matching nodes by name/file path, and a
      layer-color legend (API/Service/Data/UI/Utility, each a fixed color, unrecognized/
      missing layer falls back to a neutral gray). `model`-node distinct styling
      (SPEC.md §4.4) is not implemented — `NodeKind` doesn't include `"model"` until
      milestone 9 adds ORM schema parsing, so there's nothing to style differently yet.
- [x] `packages/dashboard/src/App.tsx` — added a two-tab header (Flows / Structural
      Graph) instead of always rendering the flow view; switched from the milestone-7
      hardcoded fixture import to `useGraphData()`; added a fixture-mode banner ("Showing
      sample data — run `/pathfinder`...") shown whenever real `.pf/` data isn't found.
- [x] `packages/dashboard/src/app.css` — tab styling, fixture banner, and
      `.structural-graph` layout (toolbar with search + legend, full-height canvas),
      plus a dark-mode React-Flow node background variable.
- [x] `commands/pathfinder-dashboard.md` — rewritten from stub into real instructions:
      run via `PATHFINDER_PROJECT_ROOT=<path> pnpm --filter @pathfinder/dashboard dev`,
      explains the fixture fallback, and explicitly notes this launches the dev server
      (requiring this repo's own pnpm workspace), not the milestone 11 standalone
      zero-install viewer.
- [x] Fixed a real latent gap surfaced while wiring this up: `packages/dashboard` had no
      `@types/react`/`@types/react-dom`, and `vite build` (esbuild, transpile-only) was
      silently never type-checking any JSX in the package, including milestone 7's own
      `StepPanel.tsx` — `tsc -p tsconfig.json --noEmit` fully failed before this fix.
      Added both `@types/react`/`@types/react-dom` (pinned to `^18` to match the
      installed React 18, not the `^19` pnpm resolved by default) and changed
      `packages/dashboard`'s `build` script to `tsc -p tsconfig.json --noEmit && vite
      build` so a real type error fails the build going forward, matching every other
      package's convention of `build` actually type-checking.
- [x] Verified: `pnpm -r build` (with the new type-check step) and `pnpm -r test` both
      pass across all 5 packages (61 core tests unaffected).
- [x] End-to-end smoke test against real CLI output (not just the fixture): ran
      `pathfinder scan` + `pathfinder describe` against a hand-written 4-file Express
      fixture (same shape as milestones 4–8's), started the dashboard dev server with
      `PATHFINDER_PROJECT_ROOT` pointed at it, and confirmed via `curl` that
      `/api/graph.json` and `/api/flows.json` correctly served that project's real scan
      output (not the fixture) — e.g. `flow-user-login`'s real generated data, not the
      static sample's.

### Notes / deviations from the original milestone-8 plan

- **Visual/browser verification gap, called out explicitly rather than silently
  skipped**: the `claude-in-chrome` browser extension was disconnected for this entire
  implementation pass (unlike milestone 7, where it worked and screenshots were taken)
  and reconnection attempts during the session didn't resolve it. Correctness was
  verified via `tsc --noEmit` (real type errors, not just `vite build`'s transpile-only
  pass), `vite build` succeeding, and `curl` against the running dev server confirming
  the real-data path serves correct JSON — but the new tabs UI and the React Flow
  structural graph's actual on-screen rendering (container sizing, dagre layout
  visually making sense, search-dimming behavior, legend/toolbar layout) were **not**
  visually confirmed in a live browser this pass. User explicitly chose to proceed and
  commit on this static verification rather than block further on the extension.
  Recommend a follow-up visual check (`pnpm --filter @pathfinder/dashboard dev`, open
  both tabs) next time a browser session is available, before relying on this view for
  anything user-facing.
- React Flow's node `data`/`nodeTypes` typing required a couple of real fixes beyond
  what `vite build` alone would have caught (an invalid `children: undefined` property
  on the `Node` object, an implicit-`any` custom node-renderer parameter) — only visible
  once `@types/react`/`tsc --noEmit` were actually wired in, reinforcing that the
  type-check gap fixed this milestone was worth fixing now rather than deferring.

## Milestone 9 — Data model & state-mutation tracking ✅ Done

Parse ORM schema (Prisma file / decorator-based entity classes) into `kind: "model"`
graph nodes; classify recognized ORM query calls as `reads`/`writes`/`deletes` edges
against those models; surface each flow step's `dataAccess` in the dashboard's step side
panel and give model nodes distinct treatment in the structural graph.

- [x] `packages/core/src/types.ts` — `NodeKind` gains `"model"`; new `ModelField`
      (`name`/`type`); `GraphNode` gains optional `fields`/`tableName` (model-only);
      `EdgeType` extends to `"calls" | "reads" | "writes" | "deletes"`; new `DataAccess`
      (`modelId`/`operation`); `FlowStep` gains optional `dataAccess`.
- [x] `packages/core/src/schema/prisma.ts` (new) — hand-rolled `schema.prisma` parser
      (not tree-sitter — it's a declarative DSL, per SPEC.md §4.4): `parsePrismaSchema()`
      extracts `model <Name> { ... }` blocks into `kind: "model"` GraphNodes, reading
      `@@map("table")` for `tableName` and each field line's leading `name Type` tokens
      (relation/list/optional markers stripped) for `fields`. Establishes the "own
      lightweight parser per schema format" pattern SPEC.md calls for.
- [x] `packages/core/src/orm-classifier.ts` (new) — static per-ORM method-name lookup
      tables (Prisma/TypeORM/Mongoose/Sequelize) classifying a method name as
      `reads`/`writes`/`deletes`; `classifyOrmCalls()` matches a call's receiver chain's
      last segment against known model names (case-insensitive) or `tableName`, e.g.
      `prisma.user.create` → writes edge to the `User` model.
- [x] `packages/core/src/languages/typescript.ts` — new `flattenMemberChain()` +
      `collectOrmCalls()`: captures 3+ segment member-chain call sites
      (`receiver.model.method(...)`) as `RawOrmCall { fromId, receiverChain, method }`,
      threaded through `Extracted`/`extractFromDeclaration`/route-handler extraction into
      `ParsedFile.rawOrmCalls`. A strict superset of what `collectCallNames` already
      captured for the same call sites (bare method name only) — kept as a separate
      field since ordinary `calls`-edge resolution has no use for the full chain.
- [x] `packages/core/src/graph-builder.ts` — `buildGraph()` takes an optional
      `modelNodes: GraphNode[]` param, merges them into the node map, and (when any are
      passed) runs `classifyOrmCalls()` over every parsed file's `rawOrmCalls` to add
      reads/writes/deletes edges. These edges are deliberately NOT folded into
      `GraphNode.calls`/`calledBy` (a different relationship than a `calls` edge) — the
      dashboard reads them back out via `dataAccess`, not `calls` traversal.
- [x] `packages/core/src/flows.ts` — `buildFlows()` takes an optional third `graph`
      param; when passed, each kept judgment's steps get `dataAccess` inlined from the
      step node's outgoing non-`calls` edges (SPEC.md §4.4 — flow-specific enough to
      duplicate off the graph rather than a second lookup). Left optional (not required)
      so the existing test suite's graph-less calls keep working unchanged.
- [x] `packages/cli/src/index.ts` — `scan` separately globs `.prisma` files (a second
      `scanProject()` call with `.prisma` as the only extension, since the language
      parser's own file-extension filter never matches them) and parses each into model
      nodes via `parsePrismaSchema()`, passed into `buildGraph()`. `describe` now passes
      the described graph into `buildFlows()` so `dataAccess` gets populated on write.
- [x] `packages/dashboard/src/components/StepPanel.tsx` — new `dataAccess` prop; renders
      a "Data touched" section (SPEC.md §4.7) above Calls/Called-by when present, one row
      per reads/writes/deletes entry showing the model's name and field names, color-
      coded by operation (blue/green/red).
- [x] `packages/dashboard/src/App.tsx` — now looks up the selected step's full `FlowStep`
      (not just its `nodeId`) so `dataAccess` can be threaded into `StepPanel`.
- [x] `packages/dashboard/src/components/StructuralGraph.tsx` — `model` nodes get a
      dashed border + diamond marker in their label instead of a layer color (still
      colored by `layer`, typically "Data"); reads/writes/deletes edges get their own
      colors (blue/green/red) and an inline label, distinct from plain gray `calls`
      edges; legend gained a "Model" swatch.
- [x] `packages/dashboard/src/fixtures/sample-data.ts` — added `User`/`Order` model nodes
      (with `tableName`/`fields`) and reads/writes edges + matching step `dataAccess`
      entries, so the fixture-mode dashboard demonstrates the new UI without a real scan.
- [x] `agents/step-describer.md` — documented `kind: "model"` (plus its `fields` input)
      and how to summarize one: a sentence about the real-world entity it represents
      based on name + fields, since there's no function body to summarize intent from.
- [x] Unit tests (vitest, `packages/core`): 28 new tests —
      `schema/prisma.test.ts` (5: field/model extraction, multiple blocks, `@@map`,
      sourceHash stability, comment/`@@`-attribute skipping), `orm-classifier.test.ts`
      (8: method classification per ORM, receiver-name and tableName matching, unmatched
      method/model dropped), `languages/typescript.test.ts` (6 new, `rawOrmCalls`
      describe block: 3+ segment chains captured, 2-segment/bare-identifier calls not
      captured, class-method/inline-route-handler scoping, longer chains), 5 new in
      `graph-builder.test.ts` (model-node merge, edge classification, edges excluded
      from calls/calledBy, unmatched receiver dropped, no-op with zero model nodes), 4
      new in `flows.test.ts` (dataAccess inlined/omitted/multi-edge, unset when no graph
      passed). All 89 core tests passing; `pnpm -r build`/`pnpm -r test` green across all
      5 packages.
- [x] End-to-end smoke test (dogfooding): hand-wrote a 4-file fixture (`schema.prisma`
      with `User`/`Order` models, `@@map("users")`; `findUserByEmail`/`createUser`/
      `deleteUser` calling `prisma.user.findUnique`/`create`/`delete`; an Express login
      route) and ran real `scan` + `describe` against it — output matched SPEC.md §4.4's
      worked example exactly (model node shape, `tableName`, reads/writes/deletes edges,
      a flow step's inlined `dataAccess`). Also started the dashboard dev server against
      this fixture's `.pf/` output and confirmed via `curl` that `/api/graph.json` /
      `/api/flows.json` serve the real model nodes and `dataAccess`-bearing step, not the
      fixture. Separately verified the incremental-diff interaction: editing only
      `schema.prisma` (adding a field) correctly re-flags the model node as `changed`
      for step-describer while correctly leaving the flow that reads it `unchanged`
      (its own step nodes' hashes didn't change) — a deliberate, not a bug, consequence
      of `dataAccess` being edge-derived rather than duplicated summary text.

### Notes / deviations from the original milestone-9 plan

- **Visual/browser verification gap, same as milestone 8**: the `claude-in-chrome`
  extension was not connected this pass either, so the dashboard's new "Data touched"
  panel styling and the structural graph's dashed model-node borders / colored
  reads-writes-deletes edges were verified via `tsc --noEmit` + `vite build` succeeding
  and real CLI output served correctly over `curl`, but not visually confirmed in a live
  browser. Recommend a follow-up visual check next time a browser session is available.
- A pre-existing quirk (not introduced this milestone) surfaced while writing
  `rawOrmCalls` tests: a class's own `Extracted.body` is its whole class body, so
  `collectCallNames`/`collectOrmCalls` on it also picks up its methods' call sites — the
  class node ends up reporting the same call site its method already reports. This
  already existed for `rawCalls`/`calls`-edge resolution before this milestone; ORM-call
  extraction just reuses the same body-walking mechanism and inherits it. Left as-is
  (out of scope to fix here) but called out explicitly since it surprised a test
  assertion during development.

## Milestone 10 — Post-commit hook + config ✅ Done

Real `manual`/`auto` mode logic in `hooks/post-commit.sh`, and `--auto-update` wired up
in `commands/pathfinder.md` to actually install it.

- [x] Resolved two open design questions before implementing, both surfaced by the user
      mid-planning rather than discovered later:
      - **Only commits to the repo's main branch should trigger the hook.** A git
        `post-commit` hook fires on every commit regardless of branch; without a gate,
        `.pf/` churn would land on every feature branch's history. `hooks/post-commit.sh`
        now derives the target branch from `origin/HEAD` (falls back to the literal
        `main` if no remote/symbolic-ref resolves), compares it to the current branch via
        `git symbolic-ref --short HEAD`, and exits 0 immediately on a mismatch.
      - **`auto` mode must never require an `ANTHROPIC_API_KEY`.** SPEC.md §4.6's own
        wording ("calls the LLM directly using a configured API key") was written with a
        raw-API-key CI/headless setup in mind, but the user's actual target audience for
        this plugin is subscription-authenticated (Claude Pro/Max) users — an API key
        requirement would exclude them entirely. Rejected the Anthropic TypeScript SDK
        approach (would need `@anthropic-ai/sdk` + a key) in favor of shelling out to the
        `claude` CLI's own non-interactive mode (`claude -p`), which authenticates
        exactly like an interactive session (no key) and still has Read/Grep tool access.
        Concretely, `auto` mode re-runs `claude -p "/pathfinder" --output-format text` —
        reusing this plugin's own existing orchestration command headlessly — rather than
        reimplementing batching/dispatch logic a second time inside the hook.
- [x] `hooks/post-commit.sh` — rewritten from the milestone-1 stub into real logic:
      1. Resolve `target_root` via `git rev-parse --show-toplevel` and `cd` into it (the
         hook runs in the **target** project's repo, not this plugin's own checkout).
      2. Branch gate (above) — exit 0 silently on any non-main-branch commit.
      3. Guard `node` is on PATH; if not, print a message and exit 0 (never fail the
         commit).
      4. Run the deterministic step via an **absolute** path to this plugin's own built
         CLI: `node "$plugin_root/packages/cli/dist/index.js" scan`. `$plugin_root` is a
         literal placeholder (`PATHFINDER_PLUGIN_ROOT`) in the source-controlled copy
         under `hooks/` — see the design note below on why it can't be
         `${CLAUDE_PLUGIN_ROOT}`. Guard `scan`'s exit code too (don't let `set -eu` abort
         silently past this point without an explanatory message).
      5. Read `mode` out of `.pf/config.json` via a plain `grep`/`sed` (no JSON tool
         guaranteed on PATH in a bare git-hook shell); default to `manual` if the file or
         key is missing.
      6. `manual` (default): stop here — structural data is already refreshed; dirty
         nodes sit in `.pf/diff-overlay.json` for the next interactive `/pathfinder` run.
      7. `auto`: guard `claude` is on PATH (message + exit 0 if not — structural data was
         still refreshed, so this degrades gracefully rather than failing); then run
         `claude -p "/pathfinder" --output-format text`, printing (not failing on) any
         non-zero exit — a failed LLM stage must never fail the git commit that already
         succeeded.
- [x] `commands/pathfinder.md` — added a new "## 0. `--auto-update`" section, handled
      before the normal pipeline runs (and instead of it, for that invocation):
      1. Copy `hooks/post-commit.sh` to the **target** repo's `.git/hooks/post-commit`
         (not this plugin's own), `chmod +x` it, and — critically — substitute the
         `plugin_root="PATHFINDER_PLUGIN_ROOT"` placeholder for this plugin's actual
         absolute install directory before writing. Refuse to silently overwrite an
         existing non-Pathfinder `post-commit` hook (checks for a `pathfinder:` marker
         string first, asks the user if the marker's absent).
      2. Ask the user `manual` vs `auto` and write the choice to `.pf/config.json`'s
         `mode` field (creating the file from `DEFAULT_CONFIG`'s shape if needed,
         otherwise only touching the `mode` key).
      3. Report what was installed, and that the hook only acts on main-branch commits.
      Also removed the "`--auto-update` not implemented" line from the command's own
      "Not yet implemented" section, since this milestone closes that gap.
- [x] No `packages/core`/`packages/cli` TypeScript changes were needed — `PathfinderMode`
      (`"manual" | "auto"`) and `DEFAULT_CONFIG` already existed from milestone 1, and
      `pathfinder scan`'s CLI behavior (called by the hook) was already correct as of
      milestone 6. This milestone is entirely `hooks/post-commit.sh` + `commands/
      pathfinder.md`.
- [x] `pnpm -r build` and `pnpm -r test` both pass unchanged (89 core tests; no new
      packages touched — nothing to regress).
- [x] End-to-end smoke test against a real git repo (not just `sh -n` syntax checking):
      built a throwaway fixture repo (`main` branch, one TS file with a `main()` entry
      point) under the scratchpad, installed the hook with a real path substituted for
      `PATHFINDER_PLUGIN_ROOT`, and exercised all four branches of the hook's logic by
      actually committing:
      - `manual` mode on `main`: `pathfinder scan` ran for real, wrote a correct
        `.pf/graph.json`/`flows.json`/`diff-overlay.json`, exit 0, no LLM call attempted.
      - A commit on a `feature/test` branch: hook exited 0 immediately; confirmed
        `.pf/graph.json` was *not* regenerated (proving the branch gate actually blocks
        the deterministic step too, not just the LLM step).
      - `auto` mode with `node` stripped from `PATH`: hit the new `node`-missing guard,
        printed the expected message, exit 0 (this caught a real gap — see notes below).
      - `auto` mode with `node` present but `claude` stripped from `PATH`: `scan` ran
        correctly, then hit the `claude`-missing guard with the expected message, exit 0.
      - (Separately, in an earlier pass with the real `claude` CLI on PATH — this
        session's own — confirmed `claude -p "/pathfinder" --output-format text` is
        actually invoked with the right arguments; it returned "Unknown command:
        /pathfinder" only because the scratch fixture repo has no plugin marketplace
        entry registering this plugin's commands, which is expected for a throwaway
        fixture and not a real defect.)

### Notes / deviations from the original milestone-10 plan

- **`${CLAUDE_PLUGIN_ROOT}` cannot be used inside `hooks/post-commit.sh` itself**, even
  though it's the standard mechanism other installed plugins (e.g. `security-guidance`)
  use to locate their own files. That env var is only ever injected by Claude Code's own
  hook runner (for PreToolUse/PostToolUse-style hooks invoked *during a Claude Code
  session*) — a git `post-commit` hook is invoked directly by `git commit` with no Claude
  Code process involved, so the var is simply unset there. Confirmed this by grepping the
  installed reference plugins under `~/.claude/plugins/marketplaces/claude-plugins-
  official/` — every `${CLAUDE_PLUGIN_ROOT}` reference found lives in `commands/*.md` or
  a hook invoked via `hooks.json`'s own args, never inside a plain shell script meant to
  run standalone. Landed on baking the absolute path in as a literal string substitution
  at install time (`--auto-update` step 1) instead — the only mechanism that actually
  works for a script invoked outside any Claude Code process.
- **`claude -p "/pathfinder"` invoking a registered slash command headlessly is an
  assumption, not something verified against a real plugin-registered project this
  pass** — the smoke test's throwaway fixture repo has no plugin marketplace entry, so
  the actual command dispatch (as opposed to the CLI invocation shape/argument
  correctness, which *was* verified) couldn't be exercised end-to-end. This is a
  reasonable, well-established pattern (slash commands are prompt expansion, identical in
  `-p` and interactive mode) but worth a real-world confirmation once this plugin is
  actually installed via a marketplace in a live auto-mode target project.
- `graph-reviewer` (referential-integrity validation) is still not wired into the hook's
  deterministic step, consistent with milestone 6/9's prior notes that it remains
  unimplemented — its own stub is milestone-6-numbered in `agents/graph-reviewer.md` but
  was never picked up ahead of its listed number, and this milestone didn't change that.
- Mode-reading in the hook uses a plain `grep -o`/`sed` pair rather than a JSON parser —
  deliberate, since a bare POSIX `sh` git-hook context can't assume `jq`/`node -e` is a
  reliable dependency-free choice, and the only value ever being extracted is one known
  string key (`mode`) with a small enumerated value set (`manual`/`auto`).

## Milestone 11 — `pathfinder-viewer` npx package ✅ Done

Standalone static viewer, no plugin/API key required.

- [x] Resolved the design question before implementing: `packages/dashboard` already
      builds via Vite into a static `dist/` bundle, and its dev-only
      `pfDataMiddleware` (milestone 8) already documented in its own comments that it
      exists specifically to be swapped for "milestone 10/11's standalone
      `pathfinder-viewer` static server — same URLs, same fetch code, only the server
      behind them differs." So `packages/viewer` depends on `@pathfinder/dashboard`
      (workspace dependency, for its built assets) rather than duplicating any UI code,
      and implements a small `node:http` static file server — no Express/`serve-handler`
      dependency, consistent with `packages/cli`'s existing "plain Node CLI" convention
      and this package's own "zero-install-friction npx package" goal.
- [x] `packages/viewer/src/index.ts` — rewritten from the milestone-1 stub into a real
      server:
      - `createViewerServer(projectRoot)` — exported factory (not just a `main()` side
        effect) so it's unit-testable without spawning a subprocess. Routes
        `/api/graph.json` and `/api/flows.json` to a live read of
        `<projectRoot>/.pf/{graph,flows}.json` (404 if missing — same contract as
        `vite.config.ts`'s `pfDataMiddleware`), and everything else to a static-asset
        handler serving `@pathfinder/dashboard`'s built `dist/` (resolved relative to
        this package's own install location via `import.meta.url`, so it works both
        inside the pnpm workspace and once actually packed as a normal npm dependency).
      - Static handler: strips query/hash, resolves the requested path against
        `dashboardDist`, and rejects (400) anything that normalizes outside that
        directory — defends against a percent-encoded `../` traversal payload. Falls
        back to `index.html` for a missing/non-file path (client-side-routed SPA,
        matching Vite dev server's own behavior), with a clear error only if
        `index.html` itself is missing (dashboard never built).
      - `main()` — resolves the target project path from `argv[0]` (default cwd), reads
        `PORT` from env (default 4173), warns (but still serves — the dashboard falls
        back to fixture data client-side) if `.pf/graph.json` doesn't exist yet, and
        exits 1 with a clear message only if `@pathfinder/dashboard`'s own build is
        missing (`pnpm --filter @pathfinder/dashboard build` not yet run).
      - `main()` is guarded behind an `import.meta.url` entry-point check (`if
        (process.argv[1] === fileURLToPath(import.meta.url)) main();`) — needed so
        `index.test.ts` can import `createViewerServer` without triggering a real
        `process.exit`/port bind as a side effect of the import.
- [x] `packages/viewer/package.json` — added `@pathfinder/dashboard: workspace:*` as a
      real dependency (was stub-only with zero deps beyond devDependencies); dropped
      `--passWithNoTests` from the `test` script now that real tests exist, per this
      repo's own stated convention (PLAN.md milestone 1 notes) of removing that flag
      once a package has real coverage.
- [x] Tests (vitest, `packages/viewer/src/index.test.ts`, 5 cases): `/api/graph.json`
      and `/api/flows.json` each serving real file content when present, each 404ing
      when `.pf/` is missing, and the path-traversal guard — the traversal test sends a
      raw, un-normalized `GET /%2e%2e/%2e%2e/%2e%2e/etc/passwd` over a plain `net.Socket`
      rather than via `fetch()`/`curl`, since both of those normalize `..` out of the URL
      *client-side* before the request ever reaches the server, which would make a
      `fetch()`-based version of this test pass even with the guard removed. All 5
      tests + full existing 89-test core suite pass; 94 tests total, `pnpm -r
      build`/`pnpm -r test` green across all 5 packages.
- [x] End-to-end smoke test against real CLI output (not just unit tests): scanned a
      hand-written single-file fixture with real `pathfinder scan`, started
      `packages/viewer/dist/index.js <fixture>` pointed at it, and via `curl` confirmed:
      `/` serves the dashboard's real built `index.html` (200, correct content-type);
      `/api/graph.json` and `/api/flows.json` serve the fixture's actual scan output
      (not sample data); a real static JS asset (`/assets/index-*.js`) serves with the
      correct `text/javascript` content-type; an arbitrary unknown route
      (`/some/client/route`) falls back to `index.html` (SPA behavior); and — via a raw
      socket `nc` request, since `curl`'s own client-side normalization defeated a naive
      test — a percent-encoded traversal payload is rejected with a real `400`. Also
      separately verified the "no `.pf/graph.json` yet" degradation path (empty target
      project directory): server still starts and still serves the dashboard shell (200
      on `/`, 404 on `/api/graph.json`), with a clear stderr warning rather than a crash.
- [x] Confirmed `--auto-update`'s branch-gating (milestone 10) and this milestone are
      independent — the post-commit hook was never changed by this milestone, and this
      viewer doesn't touch `.pf/` at all (strictly read-only, no `scan`/`describe` calls
      anywhere in `packages/viewer`), so it can't accidentally trigger any git-hook-side
      effects regardless of which branch its target project happens to be on.

### Notes / deviations from the original milestone-11 plan

- **Visual/browser verification gap, same as milestones 8/9**: the `claude-in-chrome`
  extension reported "not connected" when attempted this pass. Correctness was verified
  via `tsc --noEmit`/build success, the full vitest suite (including the raw-socket
  traversal test), and `curl`/raw-socket checks against a live running server serving
  real scan output — but the dashboard's actual on-screen rendering when loaded through
  this new static server (as opposed to the Vite dev server, already visually confirmed
  in milestone 7) was not visually re-confirmed in a live browser this pass. Given the
  server is a byte-for-byte passthrough of the same built dashboard assets and the same
  `/api/*.json` URL contract already used successfully by the dev-server middleware, this
  is a low-risk gap, but still worth a follow-up visual check next time a browser session
  is available.
- **`npx pathfinder-viewer <path>` (actual npm-registry distribution) is explicitly out
  of scope for this milestone**, not an oversight: SPEC.md §7's open-questions section
  still lists "final published npm package name" as an undecided item (bare `pathfinder`
  is taken), and `@pathfinder/dashboard: workspace:*` only resolves inside this pnpm
  workspace — publishing `pathfinder-viewer` standalone would need that swapped for a
  real published version range, plus a decision on whether `@pathfinder/dashboard`
  itself gets published or its `dist/` gets inlined into the viewer package at publish
  time. This milestone delivers the actual server/viewer implementation, runnable today
  via `node packages/viewer/dist/index.js <path>` (or `pnpm --filter pathfinder-viewer
  exec pathfinder-viewer <path>` once workspace bins are linked); real `npx` publishing
  mechanics are a distribution concern, not something SPEC.md's milestone 11 title
  ("standalone static viewer") itself asks for, and not resolvable until the SPEC.md §7
  package-naming decision is made.
- No new MIME types beyond what `packages/dashboard`'s actual Vite build output uses
  today (`.html`/`.js`/`.css`, plus a handful of asset types kept for forward
  compatibility: `.json`/`.svg`/`.png`/`.ico`/`.woff`/`.woff2`) — the static handler
  falls back to `application/octet-stream` for anything else rather than maintaining an
  exhaustive MIME table.

## Milestone 12 — `/pathfinder-export` ⬜ Not started

Static docs site generator.

## Milestone 13 — Polish ⬜ Not started

Multi-language support beyond TS/JS, monorepo path scoping, `/pathfinder-explain`,
README, install script.
