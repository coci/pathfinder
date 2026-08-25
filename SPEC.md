# Pathfinder — Project Spec

## 1. What this project is

**Pathfinder** is a Claude Code / Cursor plugin that analyzes a codebase and produces an
**interactive, flow-first documentation dashboard**. Instead of just showing "here's the
whole codebase as a graph," it is built around **flows**: named, ordered sequences of
steps (functions/classes/methods) that represent how a piece of business logic or a
request actually executes from start to finish.

Primary use case: a new developer (or PM, or reviewer) opens the dashboard, sees a list
of flows in the project (e.g. "User Checkout", "Login", "Password Reset"), clicks one,
sees the ordered steps of that flow with function/class names, and can click any step to
get a plain-English description of what that piece of code does — without reading the
source.

Secondary use case: keep this documentation live via a git hook, so it never goes stale.

This is a documentation tool first, a code-graph tool second. The graph/structural view
exists to support the flow view, not the other way around.

---

## 2. Reference project: Understand-Anything

Pathfinder is inspired by (but not a clone of) an existing open-source project called
**Understand-Anything** (github.com/Egonex-AI/Understand-Anything, ~80k stars, MIT
license, originally by Lum1104, maintained by Egonex-AI). Understanding how it works is
useful context for Claude Code when building Pathfinder, since we are reusing several of
its architectural ideas but changing the focus and UX.

### How Understand-Anything works

- It's a **Claude Code Plugin** (also ported to Codex, Cursor, Copilot, Gemini CLI, and
  ~15 other AI coding platforms via an install script).
- Installed via `/plugin marketplace add Egonex-AI/Understand-Anything` then
  `/plugin install understand-anything`.
- Core command: `/understand` — runs a **multi-agent pipeline** that scans the whole
  project and builds a knowledge graph of every file, function, class, and dependency,
  saved to `.ua/knowledge-graph.json` (legacy projects use `.understand-anything/`).
- **Multi-agent pipeline** (6 agents total):
  1. `project-scanner` — discovers files, detects languages/frameworks
  2. `file-analyzer` — extracts functions, classes, imports; produces graph nodes/edges
     (runs in parallel, up to 5 concurrent, 20–30 files per batch)
  3. `architecture-analyzer` — assigns architectural layers (API, Service, Data, UI,
     Utility) with a color-coded legend
  4. `tour-builder` — generates guided learning tours ordered by dependency
  5. `graph-reviewer` — validates graph completeness/referential integrity (runs inline
     by default; `--review` flag triggers a full LLM review pass)
  6. `domain-analyzer` (used by a separate `/understand-domain` command) — extracts
     business domains, flows, and process steps — i.e. the "domain view," which is the
     part conceptually closest to what Pathfinder is built entirely around
  7. `article-analyzer` (used by `/understand-knowledge`) — separate feature for parsing
     wiki-style knowledge bases (Karpathy-pattern LLM wikis), not relevant to Pathfinder
- **Hybrid deterministic + LLM approach**: tree-sitter does structural extraction
  (imports, exports, function/class defs, call sites, inheritance) — deterministic, same
  input always gives same output, and also powers fingerprint-based change detection.
  The LLM layer reads that structure plus original source to add plain-English
  summaries, tags, layer assignments, and domain/flow mapping. This split is the single
  most important architectural idea to carry over into Pathfinder.
- **Incremental updates**: subsequent `/understand` runs only re-analyze changed files
  (fingerprint diffing), which keeps token cost low after the first full run.
- **Dashboard**: `/understand-dashboard` opens an interactive local web app — pan, zoom,
  search, click nodes for summaries/relationships/guided tours. The "domain view" shows
  flows as a horizontal step graph.
- **Viewing without Claude Code**: once `.ua/` is generated and committed to the repo,
  anyone can view it with zero LLM/API dependency via
  `npx <release-url>/understand-anything-viewer.tgz /path/to/project` — a pure static
  local server reading the committed JSON. This is a key design pattern to copy exactly.
- **Keeping it fresh**: `/understand --auto-update` installs a **post-commit hook** that
  incrementally patches the graph on every commit.
- **Other commands**: `/understand-chat` (ask questions about the codebase),
  `/understand-diff` (impact analysis of current changes), `/understand-explain <file>`
  (deep dive), `/understand-onboard` (generate onboarding guide), `/understand src/sub`
  (scoped analysis for monorepos).
- Tech stack: TypeScript/Node, pnpm workspaces, Vite dev server for the dashboard,
  vitest for tests, tree-sitter for parsing.
- Large graphs (10MB+) are tracked with git-lfs.

### What Pathfinder borrows vs. changes

| Idea | Borrow as-is | Change |
|---|---|---|
| Tree-sitter + LLM hybrid split | ✅ Yes | — |
| Multi-agent pipeline structure | ✅ Yes | Fewer agents; flow-detection is central, not a bonus feature |
| Committed JSON graph, viewable without the plugin | ✅ Yes | Data dir is `.pf/` not `.ua/` |
| Incremental fingerprint-based updates | ✅ Yes | — |
| Post-commit hook for freshness | ✅ Yes | — |
| Structural graph as the primary UI | ❌ No | Flow list is the primary UI; structural graph is secondary/supporting |
| Generic knowledge-graph framing ("graphs that teach") | ❌ No | Framed explicitly as living documentation — should be able to export a static docs site, not just an interactive local viewer |
| Multi-platform installer for 15+ CLIs | ❌ Not initially | Ship for Claude Code first; consider Cursor/others later |

---

## 3. Naming conventions (decided)

- **Plugin / project name**: `Pathfinder`
- **Data directory** (committed to repo): `.pf/`
  - `.pf/graph.json` — full structural graph (nodes, edges)
  - `.pf/flows.json` — detected flows (ordered steps, descriptions)
  - `.pf/config.json` — user config (language, scoped paths, entry-point overrides)
  - `.pf/intermediate/` — local scratch, **gitignored**
  - `.pf/diff-overlay.json` — local scratch, **gitignored**
- **Slash commands**:
  - `/pathfinder` — full analysis (scan + parse + detect flows + describe)
  - `/pathfinder <path>` — scoped analysis (e.g. `/pathfinder src/frontend`)
  - `/pathfinder-flow "<name or entry point>"` — trace/regenerate a single flow
  - `/pathfinder-dashboard` — launch the interactive local dashboard
  - `/pathfinder-explain <file-or-function>` — deep dive a single file/function
  - `/pathfinder --auto-update` — install the post-commit hook for incremental updates
  - `/pathfinder-export` — generate a static, hostable docs site from the current graph
    (Pathfinder-specific — no equivalent in Understand-Anything)
- **Viewer without the plugin**: `npx pathfinder-viewer /path/to/project` (mirrors the
  `npx .../understand-anything-viewer.tgz` pattern) — reads `.pf/` only, no LLM/API key
  needed, fully local and read-only.
- **npm naming caution**: bare `pathfinder` is already taken on npm (unrelated old
  package). Use a scoped or suffixed package name for anything actually published, e.g.
  `pathfinder-docs`, `@yourorg/pathfinder`, or `pathfinder-cli`. The **plugin display
  name** and **slash commands** can still be "Pathfinder" regardless of the published
  package name — plugin marketplace names are independent of npm registry names.

---

## 4. Architecture

### 4.1 High-level pipeline

```
/pathfinder
   │
   ▼
[1] project-scanner agent/script  →  discover files, detect languages/frameworks
   │
   ▼
[2] parser (tree-sitter, deterministic, NOT an LLM call)
   →  extract functions, classes, methods, imports, call sites, inheritance
   →  produce raw structural graph (nodes + edges), no descriptions yet
   │
   ▼
[3] entry-point detector (deterministic pattern rules + LLM fallback for ambiguous cases)
   →  find HTTP routes, CLI command handlers, event listeners, main() equivalents
   │
   ▼
[4] flow-tracer agent
   →  from each entry point, walk the call graph outward (deterministic graph walk)
   →  produce candidate flows: ordered list of node IDs from start to termination
   →  LLM decides: is this candidate actually a meaningful flow worth documenting?
   →  LLM names the flow and writes a flow-level description
   │
   ▼
[5] step-describer agent
   →  for each node touched by a flow (or all nodes, batched), generate a short
      plain-English description
   →  MUST be cacheable/skippable: only re-describe nodes whose source hash changed
      since the last run (this is the main cost-control mechanism)
   │
   ▼
[6] graph-writer (deterministic script)
   →  merge everything into .pf/graph.json and .pf/flows.json
   │
   ▼
/pathfinder-dashboard
   →  static local server + frontend reads .pf/*.json, zero LLM calls at view time
```

### 4.2 Division of responsibility: deterministic vs. LLM

This split is the most important architectural decision in the whole project — get it
wrong and either (a) costs balloon because everything goes through an LLM, or (b) the
flows/descriptions are low quality because nothing does.

| Task | Deterministic (script/tree-sitter) | LLM agent |
|---|---|---|
| File discovery, language/framework detection | ✅ | |
| Parse AST, extract functions/classes/imports/call sites/inheritance | ✅ | |
| Build raw call graph (nodes + edges) | ✅ | |
| Detect obvious entry points (routes via known framework patterns, `main()`, CLI arg parsers) | ✅ | fallback for ambiguous/custom patterns |
| Walk call graph from entry point to build ordered step sequence | ✅ | |
| Decide if a candidate sequence is a "real" flow worth surfacing | | ✅ |
| Name a flow, write flow-level description | | ✅ |
| Write plain-English description of an individual function/class | | ✅ |
| Assign architectural layer (API/Service/Data/UI/Utility) | | ✅ (or heuristic first pass + LLM refine) |
| Detect what changed since last run (fingerprint diff) | ✅ | |
| Merge/write final JSON | ✅ | |
| Parse ORM schema (Prisma file / decorator-based entity classes) into model nodes | ✅ | |
| Classify a query call (`prisma.user.create`, `Model.findOneAndDelete`, etc.) as reads/writes/deletes against a known model | ✅ (method-name heuristic table) | fallback for unrecognized ORM/query patterns |
| Summarize a step's data access in plain English for display (e.g. "creates a new User") | | ✅ |

### 4.3 Multi-agent breakdown (Claude Code agents)

Following Understand-Anything's pattern of specialized sub-agents, each with a narrow
job and its own prompt file under `agents/`:

1. **`project-scanner`** — discovers files, detects stack, produces a file manifest.
2. **`file-analyzer`** — wraps the tree-sitter parsing step; can run in parallel across
   batches of files (20–30 files per batch, similar concurrency limit to
   Understand-Anything, e.g. up to 5 concurrent batches).
3. **`entry-point-detector`** — identifies flow starting points.
4. **`flow-tracer`** — walks the graph from entry points, filters/names/describes flows.
5. **`step-describer`** — writes per-node plain-English descriptions, batched, with
   caching by content hash so unchanged code is never re-described.
6. **`graph-reviewer`** — validates the final graph/flows for referential integrity
   (every step in a flow must resolve to a real node) before writing to disk.

### 4.4 Data model (`.pf/graph.json` + `.pf/flows.json`)

```jsonc
// .pf/graph.json
{
  "version": "1.0",
  "generatedAt": "2026-08-25T12:00:00Z",
  "nodes": [
    {
      "id": "src/auth/login.ts#loginUser",
      "kind": "function", // function | class | method | model
      "name": "loginUser",
      "filePath": "src/auth/login.ts",
      "layer": "Service",
      "summary": "Validates credentials and issues a session token.",
      "calls": ["src/db/users.ts#findUserByEmail", "src/auth/tokens.ts#issueToken"],
      "calledBy": ["src/routes/auth.ts#postLogin"],
      "sourceHash": "a1b2c3..." // for incremental re-description
    },
    {
      "id": "src/db/users.ts#findUserByEmail",
      "kind": "function",
      "name": "findUserByEmail",
      "filePath": "src/db/users.ts",
      "layer": "Data",
      "summary": "Looks up a user by email address.",
      "calls": [],
      "calledBy": ["src/auth/login.ts#loginUser"],
      "sourceHash": "d4e5f6..."
    },
    {
      "id": "prisma/schema.prisma#User",
      "kind": "model",
      "name": "User",
      "filePath": "prisma/schema.prisma",
      "layer": "Data",
      "tableName": "users",
      "fields": [
        { "name": "id", "type": "String" },
        { "name": "email", "type": "String" },
        { "name": "passwordHash", "type": "String" }
      ],
      "calls": [],
      "calledBy": [],
      "sourceHash": "b7c8d9..."
    }
  ],
  "edges": [
    { "from": "src/routes/auth.ts#postLogin", "to": "src/auth/login.ts#loginUser", "type": "calls" },
    { "from": "src/db/users.ts#findUserByEmail", "to": "prisma/schema.prisma#User", "type": "reads" }
  ]
}
```

`kind: "model"` nodes represent an ORM entity/table (§4.2's new schema-parsing row) and
carry two additional optional fields not used by other kinds: `fields` (best-effort
ORM-reported field name/type pairs) and `tableName` (the underlying table/collection
name, when it differs from the model's code-level name). `EdgeType` extends from just
`"calls"` to `"calls" | "reads" | "writes" | "deletes"` — a `reads`/`writes`/`deletes`
edge always goes from a `function`/`method` node to a `model` node, and a single pair of
nodes may have more than one such edge (a function that both reads and writes the same
model gets two edges). Edges are classified via a static per-ORM method-name lookup
table (§4.2) — e.g. for Prisma, `findUnique`/`findMany`/`findFirst`/`count` → `reads`,
`create`/`createMany`/`upsert`/`update`/`updateMany` → `writes`,
`delete`/`deleteMany` → `deletes`; similar tables cover TypeORM/Mongoose/Sequelize's
common method names — not general SQL/data-flow analysis.

Known limitations of this milestone (deliberately out of scope, not solved later within
it — see the open question in §7 for whether to revisit): no raw SQL / query-builder
string parsing, only direct ORM method calls on a recognized model reference are
classified; no cross-model relation/cascade traversal (e.g. touching `Order` is not
automatically understood to cascade to `OrderItem` via a foreign key) — each edge
reflects only the model directly referenced in the call. Prisma's `schema.prisma` is
parsed with its own lightweight parser (it's a declarative DSL, not TS/JS, so
tree-sitter's TS/JS grammar doesn't apply) — the first ORM/schema-specific parser in the
project, establishing the pattern any future schema format would follow.

```jsonc
// .pf/flows.json
{
  "version": "1.0",
  "flows": [
    {
      "id": "flow-login",
      "name": "User Login",
      "description": "Handles credential validation and session creation when a user logs in.",
      "entryPoint": "src/routes/auth.ts#postLogin",
      "steps": [
        { "nodeId": "src/routes/auth.ts#postLogin", "order": 1 },
        { "nodeId": "src/auth/login.ts#loginUser", "order": 2 },
        {
          "nodeId": "src/db/users.ts#findUserByEmail",
          "order": 3,
          "dataAccess": [{ "modelId": "prisma/schema.prisma#User", "operation": "reads" }]
        },
        { "nodeId": "src/auth/tokens.ts#issueToken", "order": 4 }
      ]
    }
  ]
}
```

(Node-level `summary` is looked up from `graph.json` by `nodeId` when rendering a step —
flows.json does not duplicate descriptions. `dataAccess` is the one exception to that
rule: it's derived from the step node's outgoing `reads`/`writes`/`deletes` edges at
flow-build time and inlined directly onto the step, since it's flow-specific enough — a
node can be part of multiple flows and its data access is worth seeing per-step without
a second graph.json lookup — to warrant duplication, unlike the purely node-level
`summary`.)

### 4.5 Incremental updates

- Every node stores a `sourceHash` (hash of the function/class's source text).
- On re-run: re-parse changed files only (tree-sitter is cheap and deterministic), diff
  node hashes, and only send **changed nodes** to `step-describer`.
- If a changed node is part of an existing flow, that flow's description may also need
  regeneration — flag flows touching changed nodes for `flow-tracer` review, but don't
  necessarily regenerate the whole flow if only wording changed and structure didn't.
- If a flow's structural step sequence changed (a new call inserted, a call removed),
  regenerate the flow entirely.

### 4.6 Post-commit hook

- Installed via `/pathfinder --auto-update`.
- Hook script (`hooks/post-commit.sh`) shells out to a plain Node CLI script — **not**
  an interactive Claude Code session, since git hooks can't drive an agent conversation.
- Hook always runs the deterministic diff/parse step immediately (cheap, no API key
  needed).
- For the LLM description/flow step after a commit, two supported modes (make this
  configurable in `.pf/config.json`):
  - **`manual`** (default) — hook only updates structural data; new/changed nodes are
    queued as "needs description," and the user runs `/pathfinder` next time they're in
    an interactive Claude Code session to fill in descriptions. No API key required.
  - **`auto`** — hook calls the LLM directly using a configured API key, for CI/headless
    setups. Optional, off by default.

### 4.7 Dashboard

- Local static web app served via a small Node server, e.g. `npx pathfinder-viewer .`
  reading `.pf/graph.json` + `.pf/flows.json` directly off disk — **no LLM calls, no
  network calls, fully read-only**, so any teammate can view it without installing the
  plugin or having an API key (this exact pattern is Understand-Anything's most
  copy-worthy design decision).
- Frontend stack suggestion: React + **React Flow** (or Cytoscape.js) for graph/flow
  rendering, Vite for dev/build.
- **Primary view: Flow list.** Left sidebar or landing view lists all flows by name.
  Clicking a flow shows:
  - Flow-level description at the top
  - Horizontal step-by-step diagram (step 1 → step 2 → ... → step N), each step showing
    function/class name + file path
  - Clicking a step opens a side panel with that node's plain-English summary, its file
    location, quick links to its callers/callees in the structural graph, and — when the
    step has a `dataAccess` entry — a "Data touched" section listing the models it
    reads/writes/deletes, each linking to that model's node (showing its `fields`) in
    the structural graph
- **Secondary view: Structural graph.** Full call graph, pannable/zoomable/searchable,
  color-coded by architectural layer — this is the Understand-Anything-style view, kept
  as a supporting/secondary tab, not the default landing experience. `model` nodes get a
  distinct visual treatment (shape/style, not a layer color) so schema entities read as
  a different kind of thing from functions/classes/methods at a glance.
- **Static export** (`/pathfinder-export`): Pathfinder-specific feature not in
  Understand-Anything — bundles the current graph + flows into a static, hostable HTML
  site (e.g. deployable to GitHub Pages/Vercel) so the flow documentation can serve as
  the project's actual public/internal docs site, not just a local interactive tool.

---

## 5. Tech stack (proposed)

- **Language**: TypeScript/Node (matches Claude Code plugin conventions and
  Understand-Anything's stack, maximizes compatibility with tree-sitter's Node bindings)
- **Parsing**: tree-sitter (`tree-sitter`, plus per-language grammar packages)
- **Package management**: pnpm (workspace-friendly, matches reference project)
- **Dashboard**: React + React Flow (or Cytoscape.js) + Vite
- **Testing**: vitest
- **Hook scripting**: plain POSIX shell calling into a Node CLI entry point

---

## 6. Build milestones (suggested order)

1. **Scaffolding**: `.claude-plugin/plugin.json`, folder structure, empty command/agent
   stub files.
2. **Deterministic core**: tree-sitter parsing for one language (pick TS or Python
   first) → raw `graph.json` with nodes/edges, no descriptions, no flows yet. Validate
   this works standalone via a test script before touching any agent/LLM code.
3. **Entry-point detection**: rule-based detector for the chosen language's common
   entry-point patterns (e.g. Express routes for TS, Flask/FastAPI routes for Python,
   `if __name__ == "__main__"` for Python, `main()` for others).
4. **Flow tracing (deterministic half)**: graph walk from entry points → candidate step
   sequences, no LLM involved yet — just prove the walk produces sensible chains.
5. **LLM integration**: wire up `flow-tracer` (naming/filtering/describing flows) and
   `step-describer` (per-node summaries) as actual Claude Code agents/commands.
6. **Incremental updates**: source hashing, diffing, skip-unchanged logic.
7. **Dashboard MVP**: flow list + step view reading a static `graph.json`/`flows.json`
   fixture (before wiring to the real pipeline) to iterate on UX fast.
8. **Wire dashboard to real pipeline output**; add the structural graph secondary view.
9. **Data model & state-mutation tracking**: parse ORM schema (Prisma file /
   decorator-based entity classes) into `kind: "model"` graph nodes; classify recognized
   ORM query calls as `reads`/`writes`/`deletes` edges against those models (§4.2, §4.4);
   surface each flow step's `dataAccess` in the dashboard's step side panel and give
   model nodes distinct treatment in the structural graph (§4.7). Deferred until after
   the dashboard MVP (milestone 7–8) exists, so there's a real UI to design the
   surfacing against rather than building extraction blind.
10. **Post-commit hook** + `.pf/config.json` for `manual`/`auto` mode.
11. **`pathfinder-viewer` npx package** — standalone static viewer, no plugin/API key
    required.
12. **`/pathfinder-export`** static docs site generator.
13. **Polish**: multi-language support beyond the first language, monorepo path
    scoping (`/pathfinder src/subdir`), `/pathfinder-explain`, README, install script.

---

## 7. Open questions / decisions still needed

- Which language to support first for tree-sitter parsing (TypeScript/JavaScript is the
  safest first target given the Node-based tooling; Python is a close second).
- Final published npm package name (bare `pathfinder` is taken — decide on
  `pathfinder-docs`, `pathfinder-cli`, or a scoped name).
- Graph viz library choice for the dashboard: React Flow vs. Cytoscape.js vs. raw D3.
- Whether `/pathfinder-export`'s static site should be a custom-built static site or lean
  on an existing static site generator (e.g. output Markdown + use something like
  Docusaurus/VitePress under the hood) — worth a quick spike before committing.
- Which ORMs beyond Prisma/TypeORM/Mongoose/Sequelize (milestone 9, §4.2/§4.4) are worth
  first-class method-name classification tables, and whether raw-SQL / query-builder
  string parsing is ever worth adding given the added complexity versus the ORM-only
  cases already covering the common case.
