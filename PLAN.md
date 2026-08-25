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

## Milestone 3 — Entry-point detection ⬜ Not started

Rule-based detector for TS/JS entry-point patterns (Express-style routes, etc.).

## Milestone 4 — Flow tracing (deterministic half) ⬜ Not started

Graph walk from entry points → candidate step sequences, no LLM involved yet.

## Milestone 5 — LLM integration ⬜ Not started

Wire up `flow-tracer` and `step-describer` as real Claude Code agents.

## Milestone 6 — Incremental updates ⬜ Not started

Source hashing, diffing, skip-unchanged logic.

## Milestone 7 — Dashboard MVP ⬜ Not started

Flow list + step view reading a static fixture (before wiring to the real pipeline).

## Milestone 8 — Wire dashboard to real pipeline output ⬜ Not started

Plus the structural graph secondary view.

## Milestone 9 — Post-commit hook + config ⬜ Not started

Real `manual`/`auto` mode logic in `hooks/post-commit.sh` and `.pf/config.json`.

## Milestone 10 — `pathfinder-viewer` npx package ⬜ Not started

Standalone static viewer, no plugin/API key required.

## Milestone 11 — `/pathfinder-export` ⬜ Not started

Static docs site generator.

## Milestone 12 — Polish ⬜ Not started

Multi-language support beyond TS/JS, monorepo path scoping, `/pathfinder-explain`,
README, install script.
