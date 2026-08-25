import { useMemo, useState } from "react";
import { FlowList } from "./components/FlowList.js";
import { FlowSteps } from "./components/FlowSteps.js";
import { StepPanel } from "./components/StepPanel.js";
import { sampleFlows, sampleGraph } from "./fixtures/sample-data.js";

// Flow list (primary view) + step view (SPEC.md §4.7). Reads static fixture data for
// now (SPEC.md §6 milestone 7) — wiring this to real .pf/graph.json + .pf/flows.json,
// and adding the structural-graph secondary view, is milestone 8.
export function App() {
  const graph = sampleGraph;
  const flows = sampleFlows.flows;

  const nodesById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph]);

  const [selectedFlowId, setSelectedFlowId] = useState<string | undefined>(flows[0]?.id);
  const [selectedStepNodeId, setSelectedStepNodeId] = useState<string | undefined>(undefined);

  const selectedFlow = flows.find((flow) => flow.id === selectedFlowId);
  const selectedStepNode = selectedStepNodeId ? nodesById.get(selectedStepNodeId) : undefined;

  const selectFlow = (flowId: string) => {
    setSelectedFlowId(flowId);
    setSelectedStepNodeId(undefined);
  };

  return (
    <div className="app">
      <header className="app__header">
        <h1>Pathfinder</h1>
      </header>

      <div className="app__body">
        <FlowList flows={flows} selectedFlowId={selectedFlowId} onSelect={selectFlow} />

        <main className="app__main">
          {selectedFlow ? (
            <>
              <h2 className="flow-detail__name">{selectedFlow.name}</h2>
              <p className="flow-detail__description">{selectedFlow.description}</p>
              <FlowSteps
                flow={selectedFlow}
                nodesById={nodesById}
                selectedStepNodeId={selectedStepNodeId}
                onSelectStep={setSelectedStepNodeId}
              />
            </>
          ) : (
            <p>No flow selected.</p>
          )}
        </main>

        {selectedStepNode && <StepPanel node={selectedStepNode} nodesById={nodesById} />}
      </div>
    </div>
  );
}
