import { useEffect, useState } from "react";
import type { Flows, Graph } from "@pathfinder/core";
import { sampleFlows, sampleGraph } from "./fixtures/sample-data.js";

export interface GraphData {
  graph: Graph;
  flows: Flows;
  // true when real .pf/*.json couldn't be loaded (no project scanned yet, or this
  // dashboard build was opened standalone) and the milestone-7 fixture is shown instead
  // — surfaced in the UI so it's never mistaken for real project data.
  isFixture: boolean;
}

// SPEC.md §6 milestone 8: fetches real pipeline output from the dev-server middleware
// (vite.config.ts's pfDataMiddleware, reading .pf/graph.json + .pf/flows.json off disk)
// and falls back to the static fixture (milestone 7) when either file is missing —
// e.g. `pathfinder scan` hasn't been run yet, or the dashboard is opened against a repo
// with no .pf/ directory at all.
export function useGraphData(): GraphData {
  const [data, setData] = useState<GraphData>({ graph: sampleGraph, flows: sampleFlows, isFixture: true });

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [graphRes, flowsRes] = await Promise.all([fetch("/api/graph.json"), fetch("/api/flows.json")]);
        if (!graphRes.ok || !flowsRes.ok) return; // keep the fixture already in state
        const [graph, flows]: [Graph, Flows] = await Promise.all([graphRes.json(), flowsRes.json()]);
        if (!cancelled) setData({ graph, flows, isFixture: false });
      } catch {
        // Network/parse error (e.g. standalone production build with no dev-server
        // middleware behind it) — keep showing the fixture rather than an error state.
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}
