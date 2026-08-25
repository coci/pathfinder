#!/usr/bin/env sh
# Installed into .git/hooks/post-commit by `/pathfinder --auto-update` (SPEC.md §4.6).
# Shells out to a plain Node CLI — git hooks can't drive an interactive Claude Code
# agent session, so this must never attempt to invoke one directly.
#
# Always runs the deterministic diff/parse step (cheap, no API key needed). The LLM
# description/flow step behavior is controlled by `mode` in .pf/config.json:
#   - "manual" (default): only structural data updates here; changed nodes are queued
#     as "needs description" for the next interactive `/pathfinder` run.
#   - "auto": calls the LLM directly using a configured API key (CI/headless setups).
#
# Not implemented yet — structural stub (SPEC.md §6, milestone 1). Real diff/describe
# logic lands in milestone 9, once packages/cli's `diff`/`describe` subcommands exist.

set -eu

echo "pathfinder: post-commit hook not implemented yet (SPEC.md §6, milestone 9)." >&2
