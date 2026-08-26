import { useMemo, useState } from "react";
import { FlowList } from "./components/FlowList.js";
import { FlowSteps } from "./components/FlowSteps.js";
import { StepPanel } from "./components/StepPanel.js";
import { StructuralGraph } from "./components/StructuralGraph.js";
import { useGraphData } from "./useGraphData.js";

type Tab = "flows" | "graph";

// Flow list (primary view) + structural graph (secondary view), per SPEC.md §4.7.
// Reads real .pf/graph.json + .pf/flows.json via useGraphData() (SPEC.md §6
// milestone 8), falling back to the milestone-7 static fixture when neither exists yet.
export function App() {
  const { graph, flows: flowsData, isFixture } = useGraphData();
  const flows = flowsData.flows;

  const nodesById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph]);

  const [tab, setTab] = useState<Tab>("flows");
  const [selectedFlowId, setSelectedFlowId] = useState<string | undefined>(flows[0]?.id);
  const [selectedStepNodeId, setSelectedStepNodeId] = useState<string | undefined>(undefined);

  const selectedFlow = flows.find((flow) => flow.id === selectedFlowId) ?? flows[0];
  const selectedStepNode = selectedStepNodeId ? nodesById.get(selectedStepNodeId) : undefined;
  const selectedStep = selectedFlow?.steps.find((s) => s.nodeId === selectedStepNodeId);

  const selectFlow = (flowId: string) => {
    setSelectedFlowId(flowId);
    setSelectedStepNodeId(undefined);
  };

  return (
    <div className="app">
      <header className="app__header">
        <h1>Pathfinder</h1>
        <nav className="app__tabs" aria-label="View">
          <button
            type="button"
            className={tab === "flows" ? "app__tab app__tab--selected" : "app__tab"}
            onClick={() => setTab("flows")}
          >
            Flows
          </button>
          <button
            type="button"
            className={tab === "graph" ? "app__tab app__tab--selected" : "app__tab"}
            onClick={() => setTab("graph")}
          >
            Structural Graph
          </button>
        </nav>
        {isFixture && (
          <span className="app__fixture-banner">
            Showing sample data — run <code>/pathfinder</code> to analyze this project.
          </span>
        )}
      </header>

      {tab === "flows" ? (
        <div className="app__body">
          <FlowList flows={flows} selectedFlowId={selectedFlow?.id} onSelect={selectFlow} />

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
              <p>No flows detected yet.</p>
            )}
          </main>

          {selectedStepNode && (
            <StepPanel node={selectedStepNode} nodesById={nodesById} dataAccess={selectedStep?.dataAccess} />
          )}
        </div>
      ) : (
        <div className="app__body app__body--graph">
          <StructuralGraph graph={graph} />
        </div>
      )}
    </div>
  );
}
