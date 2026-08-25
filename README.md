# Pathfinder

**Turn any codebase into living documentation you can click through, step by step.**
*A Claude Code / Cursor plugin for tracing and documenting code flows.*

---

**You just joined a new team. Nobody knows how "checkout" actually works anymore. Where do you even start?**

Pathfinder analyzes your project, traces every real flow through your code — from entry point to finish — and gives you an interactive dashboard where you click a flow to see its steps, and click a step to see exactly what it does in plain English. No more grepping through call sites. No more docs that went stale two sprints ago.

> **The goal isn't a graph that impresses you — it's documentation that actually gets read.**

---

## ✨ Features

### Flow-first navigation

Skip the wall of files. Open the dashboard and see your project as a list of named flows — "User Login," "Checkout," "Password Reset" — each one a straight line from where it starts to where it ends.

### Step-by-step breakdowns

Click a flow to see every step in order, with function and class names. Click any step to get a plain-English explanation of what it does, without opening the file.

### Structural graph, when you need it

Switch to the graph view for the full picture — every file, function, and class as a node, color-coded by architectural layer, searchable and clickable.

### Always up to date

Enable the post-commit hook and Pathfinder incrementally updates your flows and descriptions on every commit — only re-analyzing what changed.

### Shareable, static, zero-dependency viewing

The graph is just JSON. Commit it once and anyone on the team can open the dashboard — no Claude Code, no LLM, no API key required.

### Exportable docs site

Generate a static, hostable documentation site straight from your flow graph — deploy it to GitHub Pages or wherever your docs already live.

---

## 🚀 Quick Start

### 1. Install the plugin

```
/plugin marketplace add <your-org>/pathfinder
/plugin install pathfinder
```

### 2. Analyze your codebase

```
/pathfinder
```

Pathfinder scans your project, extracts every file, function, class, and call site, traces the flows that run through them, and writes it all to `.pf/graph.json` and `.pf/flows.json`.

> **Heads up on token usage:** the first `/pathfinder` run analyzes your whole codebase and can use a meaningful number of tokens on large projects. Subsequent runs are incremental — only changed files are re-analyzed.

### 3. Explore the dashboard

```
/pathfinder-dashboard
```

An interactive local dashboard opens with your flows listed and ready to click through.

### 4. Keep exploring

```
# Trace or regenerate a single flow
/pathfinder-flow "checkout"

# Deep-dive a specific file or function
/pathfinder-explain src/auth/login.ts

# Scope to a subdirectory (for large monorepos)
/pathfinder src/frontend

# Export a static, hostable docs site
/pathfinder-export

# Keep flows and descriptions fresh on every commit
/pathfinder --auto-update
```

---

## 📦 Share the Docs with Your Team

Pathfinder's output is just JSON under `.pf/` — **commit it once, and teammates skip the pipeline entirely.**

**What to commit:** everything in `.pf/` except `intermediate/` and `diff-overlay.json` (local scratch).

```
.pf/intermediate/
.pf/diff-overlay.json
```

**Keep it fresh:** run `/pathfinder --auto-update` once to install a post-commit hook that incrementally patches the graph so every commit ships with matching docs.

### View without Claude Code

Once `.pf/` is committed, anyone can open the dashboard with one command — no plugin, no LLM, no API key:

```
npx pathfinder-viewer /path/to/project
```

Everything is served read-only from local disk.

---

## 🔧 Under the Hood

### Tree-sitter + LLM hybrid

- **Tree-sitter (deterministic)** parses your source into a syntax tree and extracts structural facts — imports, exports, function/class definitions, call sites, inheritance. Same input, same output, every run. It also powers fingerprint-based change detection so incremental runs only touch what changed.
- **LLM (semantic)** reads that structure alongside the source to do what a parser can't: decide which call chains are real, meaningful flows, name them, and write plain-English descriptions of each step.

Structure stays reproducible. Meaning stays accurate.

### Multi-agent pipeline

The `/pathfinder` command orchestrates a small set of specialized agents:

| Agent | Role |
|---|---|
| `project-scanner` | Discover files, detect languages and frameworks |
| `file-analyzer` | Extract functions, classes, imports, and call sites |
| `entry-point-detector` | Find where flows begin — routes, CLI commands, event handlers, entry functions |
| `flow-tracer` | Walk the call graph from each entry point, filter for real flows, name and describe them |
| `step-describer` | Write plain-English descriptions for each step, only for nodes that changed |
| `graph-reviewer` | Validate the graph and flows before writing to disk |

File analysis runs in parallel across batches. Descriptions are cached by content hash, so unchanged code is never re-explained.

---

## 🤝 Contributing

Contributions are welcome:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Run the tests
4. Open a pull request

Please open an issue first for larger changes so we can discuss the approach.

---

**Stop letting your docs go stale. Start tracing what your code actually does.**

MIT License
