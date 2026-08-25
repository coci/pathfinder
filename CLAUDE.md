# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

This repository currently contains only the project specification (`SPEC.md`) and a
`LICENSE` (GPLv3). No code, package manifest, or build tooling exists yet. There are no
build/lint/test commands to run at this stage — they should be added to this file once
the scaffolding milestone (see `SPEC.md` §6, milestone 1) lands.

## What this project is

**Pathfinder** is a Claude Code / Cursor plugin that analyzes a codebase and produces an
interactive, flow-first documentation dashboard. It centers on **flows** — named, ordered
sequences of steps (functions/classes/methods) showing how a piece of business logic or a
request executes end to end — rather than a generic code graph. The structural graph is a
secondary/supporting view, not the primary UI.

Read `SPEC.md` in full before implementing anything in this repo — it is the canonical
design doc and includes the architecture, data model, naming conventions, and build
milestone order. Do not duplicate its contents here; treat it as the source of truth and
keep this file limited to things not already stated there.

## Key architectural decision to preserve

The single most important design rule (`SPEC.md` §4.2): keep a strict split between
**deterministic** work (tree-sitter parsing, call-graph construction, entry-point pattern
matching, hash-based diffing, JSON writing) and **LLM** work (deciding if a candidate call
chain is a meaningful flow, naming/describing flows, writing per-node plain-English
summaries, layer assignment). Getting this split wrong either balloons API cost or produces
low-quality docs — never route deterministic-extractable work through an LLM call.

## Naming conventions (decided, from SPEC.md §3)

- Data directory committed to repo: `.pf/` (`graph.json`, `flows.json`, `config.json`);
  `.pf/intermediate/` and `.pf/diff-overlay.json` are local scratch and gitignored.
- Slash commands: `/pathfinder`, `/pathfinder <path>`, `/pathfinder-flow`,
  `/pathfinder-dashboard`, `/pathfinder-explain`, `/pathfinder --auto-update`,
  `/pathfinder-export`.
- Standalone viewer: `npx pathfinder-viewer /path/to/project` — reads `.pf/` only, no
  LLM/API key, fully local and read-only.
- Bare `pathfinder` is taken on npm — any published package needs a scoped or suffixed
  name (e.g. `pathfinder-docs`, `pathfinder-cli`); the plugin display name and slash
  commands stay "Pathfinder" regardless.

## Reference project

Pathfinder is architecturally inspired by **Understand-Anything**
(github.com/Egonex-AI/Understand-Anything) — see `SPEC.md` §2 for the full comparison
table of what's borrowed as-is vs. changed. The tree-sitter + LLM hybrid split and the
committed-JSON-viewable-without-the-plugin pattern are borrowed directly; the
graph-first UI framing is not — Pathfinder's primary UI is the flow list.