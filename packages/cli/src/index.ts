#!/usr/bin/env node
// Entry point for the `pathfinder` CLI. Invoked by Claude Code slash commands
// (via their command markdown files under commands/) and by hooks/post-commit.sh,
// which per SPEC.md §4.6 must shell out to a plain Node CLI rather than an
// interactive agent session. Subcommands land alongside their pipeline stage
// milestones (SPEC.md §6).

import fs from "node:fs";
import path from "node:path";
import {
  applyNodeSummaries,
  buildFlows,
  buildGraph,
  DEFAULT_CONFIG,
  getParser,
  resolveEntryPoints,
  scanProject,
  traceFlows,
  type FlowJudgment,
  type NodeSummary,
  type PathfinderConfig,
} from "@pathfinder/core";

const [, , subcommand, ...args] = process.argv;

const subcommands = new Set(["scan", "diff", "describe", "export"]);

function loadConfig(rootDir: string): PathfinderConfig {
  const configPath = path.join(rootDir, ".pf", "config.json");
  if (!fs.existsSync(configPath)) return DEFAULT_CONFIG;
  return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(configPath, "utf8")) };
}

function runScan(targetArg: string | undefined): void {
  const rootDir = path.resolve(targetArg ?? ".");
  const parser = getParser("typescript");
  const config = loadConfig(rootDir);

  const files = scanProject(rootDir, { extensions: parser.fileExtensions });
  const parsedFiles = files.map((relativePath) =>
    parser.parseFile(relativePath, fs.readFileSync(path.join(rootDir, relativePath), "utf8")),
  );
  const graph = resolveEntryPoints(buildGraph(parsedFiles), parsedFiles, config);

  const pfDir = path.join(rootDir, ".pf");
  fs.mkdirSync(pfDir, { recursive: true });
  fs.writeFileSync(path.join(pfDir, "graph.json"), `${JSON.stringify(graph, null, 2)}\n`);

  // SPEC.md §6 milestone 4: deterministic candidate-flow tracing. Not written to
  // flows.json yet — that file only exists once flow-tracer's LLM half (milestone 5)
  // has named/filtered/described candidates. Written under .pf/intermediate/ (local
  // scratch, gitignored per SPEC.md §3) purely so this milestone's output is
  // inspectable without a debugger.
  const candidateFlows = traceFlows(graph);
  const intermediateDir = path.join(pfDir, "intermediate");
  fs.mkdirSync(intermediateDir, { recursive: true });
  fs.writeFileSync(
    path.join(intermediateDir, "candidate-flows.json"),
    `${JSON.stringify(candidateFlows, null, 2)}\n`,
  );

  const entryPointCount = graph.nodes.filter((n) => n.isEntryPoint).length;
  console.error(
    `pathfinder scan: wrote .pf/graph.json (${graph.nodes.length} nodes, ${graph.edges.length} edges, ` +
      `${entryPointCount} entry points) from ${files.length} files; ` +
      `traced ${candidateFlows.length} candidate flows to .pf/intermediate/candidate-flows.json.`,
  );
}

interface DescribeInput {
  nodeSummaries: NodeSummary[];
  flowJudgments: FlowJudgment[];
}

// SPEC.md §6 milestone 5: the deterministic merge/write half of LLM integration. The
// step-describer/flow-tracer agents (invoked by /pathfinder's command conversation, not
// this CLI — see agents/step-describer.md and agents/flow-tracer.md) do the judgment
// work and write their verdicts to a JSON file; this subcommand only merges those
// verdicts into graph.json and writes flows.json (SPEC.md §4.2: "merge/write final
// JSON" is deterministic, the judgment content is not).
function runDescribe(targetArg: string | undefined, inputPathArg: string | undefined): void {
  const rootDir = path.resolve(targetArg ?? ".");
  if (!inputPathArg) {
    console.error("pathfinder describe: missing required <input.json> argument.");
    process.exitCode = 1;
    return;
  }

  const pfDir = path.join(rootDir, ".pf");
  const graphPath = path.join(pfDir, "graph.json");
  if (!fs.existsSync(graphPath)) {
    console.error("pathfinder describe: .pf/graph.json not found — run `pathfinder scan` first.");
    process.exitCode = 1;
    return;
  }

  const graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
  const input: DescribeInput = JSON.parse(fs.readFileSync(path.resolve(inputPathArg), "utf8"));

  const describedGraph = applyNodeSummaries(graph, input.nodeSummaries ?? []);
  const flows = buildFlows(input.flowJudgments ?? []);

  fs.writeFileSync(graphPath, `${JSON.stringify(describedGraph, null, 2)}\n`);
  fs.writeFileSync(path.join(pfDir, "flows.json"), `${JSON.stringify(flows, null, 2)}\n`);

  console.error(
    `pathfinder describe: updated .pf/graph.json (${input.nodeSummaries?.length ?? 0} node summaries) ` +
      `and wrote .pf/flows.json (${flows.flows.length} flows).`,
  );
}

function main(): void {
  if (!subcommand || !subcommands.has(subcommand)) {
    console.error(
      `Usage: pathfinder <${[...subcommands].join("|")}> [args]\n` +
        "Not implemented yet — pipeline stages land in later milestones (SPEC.md §6).",
    );
    process.exitCode = 1;
    return;
  }

  if (subcommand === "scan") {
    runScan(args[0]);
    return;
  }

  if (subcommand === "describe") {
    runDescribe(args[0], args[1]);
    return;
  }

  console.error(`pathfinder ${subcommand}: not implemented yet (args: ${args.join(" ")})`);
  process.exitCode = 1;
}

main();
