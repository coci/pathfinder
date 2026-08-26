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
  carryForwardSummaries,
  DEFAULT_CONFIG,
  diffFlows,
  diffGraphs,
  getParser,
  parsePrismaSchema,
  resolveEntryPoints,
  scanProject,
  traceFlows,
  type Flow,
  type FlowDiffEntry,
  type FlowJudgment,
  type Flows,
  type Graph,
  type GraphNode,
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

function readJsonIfExists<T>(filePath: string): T | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

// SPEC.md §6 milestone 6 output: what the /pathfinder command's LLM stages actually
// need to act on, so they never have to reload/re-diff graph.json themselves. Local
// scratch (SPEC.md §3, already gitignored as .pf/diff-overlay.json).
interface DiffOverlay {
  isFirstRun: boolean;
  changedNodeIds: string[];
  addedNodeIds: string[];
  removedNodeIds: string[];
  // Candidates step-describer/flow-tracer can skip entirely — their previous Flow is
  // carried forward verbatim in the written flows.json already.
  unchangedFlowCount: number;
  // Candidates whose structure matches a previous flow but touch a changed/added/
  // removed node: flow-tracer should reconsider these, but may keep the existing
  // name/steps and only refresh the description (SPEC.md §4.5).
  needsReviewFlows: FlowDiffEntry[];
  // Brand-new candidates, or ones whose step sequence no longer matches any previous
  // flow: full flow-tracer judgment required, same as a first-ever run.
  newFlows: FlowDiffEntry[];
}

function runScan(targetArg: string | undefined): void {
  const rootDir = path.resolve(targetArg ?? ".");
  const parser = getParser("typescript");
  const config = loadConfig(rootDir);

  const pfDir = path.join(rootDir, ".pf");
  const graphPath = path.join(pfDir, "graph.json");
  const flowsPath = path.join(pfDir, "flows.json");
  const previousGraph = readJsonIfExists<Graph>(graphPath);
  const previousFlows = readJsonIfExists<Flows>(flowsPath);

  const files = scanProject(rootDir, { extensions: parser.fileExtensions });
  const parsedFiles = files.map((relativePath) =>
    parser.parseFile(relativePath, fs.readFileSync(path.join(rootDir, relativePath), "utf8")),
  );

  // SPEC.md §6 milestone 9: schema.prisma is parsed separately from the language
  // parser's tree-sitter pass (it's a declarative DSL, not TS/JS) into model nodes,
  // merged into the graph alongside function/class/method nodes.
  const schemaFiles = scanProject(rootDir, { extensions: [".prisma"] });
  const modelNodes: GraphNode[] = schemaFiles.flatMap((relativePath) =>
    parsePrismaSchema(relativePath, fs.readFileSync(path.join(rootDir, relativePath), "utf8")),
  );

  const graph = resolveEntryPoints(buildGraph(parsedFiles, modelNodes), parsedFiles, config);

  // SPEC.md §4.5: diff against the previous run so unchanged nodes keep their existing
  // summary and never get re-sent to step-describer. Re-parsing/rebuilding the graph
  // itself always runs in full (tree-sitter is cheap) — only the LLM half is skippable.
  const graphDiff = diffGraphs(previousGraph, graph);
  carryForwardSummaries(previousGraph, graph, graphDiff);

  fs.mkdirSync(pfDir, { recursive: true });
  fs.writeFileSync(graphPath, `${JSON.stringify(graph, null, 2)}\n`);

  const candidateFlows = traceFlows(graph);
  const flowDiff = diffFlows(previousFlows, candidateFlows, graphDiff);
  const unchangedFlows = flowDiff.filter((e) => e.status === "unchanged");
  const needsReviewFlows = flowDiff.filter((e) => e.status === "needs-review");
  const newFlows = flowDiff.filter((e) => e.status === "regenerate");

  // Carrying forward unchanged/needs-review flows now (rather than waiting for
  // `describe`) means a run that touches zero nodes can skip the LLM stages entirely
  // and still end up with a fully-formed flows.json.
  const carriedForward: Flow[] = [
    ...unchangedFlows.map((e) => e.previousFlow!),
    ...needsReviewFlows.map((e) => e.previousFlow!),
  ];
  fs.writeFileSync(flowsPath, `${JSON.stringify({ version: "1.0", flows: carriedForward }, null, 2)}\n`);

  const intermediateDir = path.join(pfDir, "intermediate");
  fs.mkdirSync(intermediateDir, { recursive: true });
  fs.writeFileSync(
    path.join(intermediateDir, "candidate-flows.json"),
    `${JSON.stringify(candidateFlows, null, 2)}\n`,
  );

  const overlay: DiffOverlay = {
    isFirstRun: !previousGraph,
    changedNodeIds: graphDiff.changedNodeIds,
    addedNodeIds: graphDiff.addedNodeIds,
    removedNodeIds: graphDiff.removedNodeIds,
    unchangedFlowCount: unchangedFlows.length,
    needsReviewFlows,
    newFlows,
  };
  fs.writeFileSync(path.join(pfDir, "diff-overlay.json"), `${JSON.stringify(overlay, null, 2)}\n`);

  const entryPointCount = graph.nodes.filter((n) => n.isEntryPoint).length;
  const dirtyNodeCount = graphDiff.changedNodeIds.length + graphDiff.addedNodeIds.length;
  console.error(
    `pathfinder scan: wrote .pf/graph.json (${graph.nodes.length} nodes, ${graph.edges.length} edges, ` +
      `${entryPointCount} entry points) from ${files.length} files; ` +
      `traced ${candidateFlows.length} candidate flows (${unchangedFlows.length} unchanged, ` +
      `${needsReviewFlows.length} need review, ${newFlows.length} new/changed); ` +
      `${dirtyNodeCount} node(s) need step-describer (${graphDiff.changedNodeIds.length} changed, ` +
      `${graphDiff.addedNodeIds.length} added, ${graphDiff.removedNodeIds.length} removed). ` +
      `See .pf/diff-overlay.json.`,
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

  // SPEC.md §6 milestone 6: `scan` already wrote flows.json with "unchanged"/
  // "needs-review" candidates' previous Flow carried forward (see DiffOverlay). Merge
  // this run's judgments on top rather than starting from scratch, so a partial
  // (incremental) run doesn't drop flows nothing was said about.
  const existingFlows: Flows | undefined = readJsonIfExists(path.join(pfDir, "flows.json"));

  const describedGraph = applyNodeSummaries(graph, input.nodeSummaries ?? []);
  const flows = buildFlows(input.flowJudgments ?? [], existingFlows?.flows ?? [], describedGraph);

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
