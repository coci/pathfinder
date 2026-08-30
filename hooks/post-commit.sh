#!/usr/bin/env sh
# Installed into .git/hooks/post-commit by `/pathfinder --auto-update` (SPEC.md §4.6),
# which rewrites PATHFINDER_PLUGIN_ROOT below to this plugin's actual absolute install
# path before copying the file. A git hook is invoked directly by `git commit`, not by
# Claude Code, so ${CLAUDE_PLUGIN_ROOT} (only ever injected by Claude Code's own hook
# runner) is never set here — the install step must bake in an absolute path instead.
#
# Shells out to a plain Node CLI (deterministic step) and, in "auto" mode, to the
# `claude` CLI's own non-interactive mode — git hooks can't drive an interactive
# Claude Code session, and this plugin targets subscription-authenticated (Pro/Max)
# users, so it must never require an ANTHROPIC_API_KEY. `claude -p` authenticates
# exactly like an interactive session (no key needed) and still has Read/Grep tool
# access, so "auto" mode re-runs the same `/pathfinder` command headlessly rather
# than reimplementing its orchestration here.

set -eu

# PATHFINDER_PLUGIN_ROOT: rewritten to an absolute path by the /pathfinder --auto-update
# install step. Left as a literal placeholder here so the source-controlled copy under
# hooks/ in this repo stays inert (falls through to the "not built" message below)
# rather than pointing at some previous machine's path if ever run unmodified.
plugin_root="PATHFINDER_PLUGIN_ROOT"

target_root=$(git rev-parse --show-toplevel)
cd "$target_root"

# Only ever act on the repo's main branch — a post-commit hook fires on every commit
# regardless of branch, and updating .pf/ from a feature branch would generate churn
# that doesn't belong on that branch's history.
target_branch=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##') || true
target_branch=${target_branch:-main}
current_branch=$(git symbolic-ref --quiet --short HEAD 2>/dev/null || true)

if [ "$current_branch" != "$target_branch" ]; then
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "pathfinder: 'node' isn't on PATH — skipping post-commit update." >&2
  exit 0
fi

# Deterministic step: cheap, no API key, no LLM. Always runs.
cli_entry="$plugin_root/packages/cli/dist/index.js"
if [ ! -f "$cli_entry" ]; then
  echo "pathfinder: CLI not found at $cli_entry — skipping post-commit update. Re-run /pathfinder --auto-update, or build the plugin with 'pnpm --filter @pathfinder/cli build'." >&2
  exit 0
fi
if ! node "$cli_entry" scan >&2; then
  echo "pathfinder: 'pathfinder scan' failed — skipping post-commit update." >&2
  exit 0
fi

mode=manual
if [ -f ".pf/config.json" ]; then
  # No JSON tool guaranteed on PATH; a plain grep is enough for this one known key.
  mode=$(grep -o '"mode"[[:space:]]*:[[:space:]]*"[a-z]*"' .pf/config.json | sed 's/.*"\([a-z]*\)"$/\1/') || true
  mode=${mode:-manual}
fi

if [ "$mode" != "auto" ]; then
  # manual (default): structural data is already updated above; changed nodes sit in
  # .pf/diff-overlay.json until the next interactive /pathfinder run fills in
  # descriptions. No LLM call here.
  exit 0
fi

if ! command -v claude >/dev/null 2>&1; then
  echo "pathfinder: mode is \"auto\" but the 'claude' CLI isn't on PATH — skipping LLM update. Structural data was still refreshed." >&2
  exit 0
fi

# auto: re-run the full pipeline headlessly. `claude -p` reuses this plugin's own
# /pathfinder command (scan + step-describer/flow-tracer dispatch + describe merge),
# authenticating the same way an interactive session would (no API key). A failure
# here must never fail the commit that already succeeded.
if ! claude -p "/pathfinder" --output-format text >&2; then
  echo "pathfinder: auto-mode headless update failed — structural data was still refreshed; run /pathfinder manually to finish descriptions." >&2
fi

exit 0
