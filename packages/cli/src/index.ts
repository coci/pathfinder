#!/usr/bin/env node
// Entry point for the `pathfinder` CLI. Invoked by Claude Code slash commands
// (via their command markdown files under commands/) and by hooks/post-commit.sh,
// which per SPEC.md §4.6 must shell out to a plain Node CLI rather than an
// interactive agent session. Subcommands land alongside their pipeline stage
// milestones (SPEC.md §6); this is a structural stub only.

const [, , subcommand, ...args] = process.argv;

const subcommands = new Set(["scan", "diff", "describe", "export"]);

function main(): void {
  if (!subcommand || !subcommands.has(subcommand)) {
    console.error(
      `Usage: pathfinder <${[...subcommands].join("|")}> [args]\n` +
        "Not implemented yet — pipeline stages land in later milestones (SPEC.md §6).",
    );
    process.exitCode = 1;
    return;
  }

  console.error(`pathfinder ${subcommand}: not implemented yet (args: ${args.join(" ")})`);
  process.exitCode = 1;
}

main();
