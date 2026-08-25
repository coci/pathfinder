import type { Flow, GraphNode } from "@pathfinder/core";

// Horizontal step-by-step diagram for the selected flow (SPEC.md §4.7): step 1 -> step
// 2 -> ... -> step N, each showing function/class name + file path. Clicking a step
// opens the side panel (handled by the parent via onSelectStep).
export function FlowSteps({
  flow,
  nodesById,
  selectedStepNodeId,
  onSelectStep,
}: {
  flow: Flow;
  nodesById: Map<string, GraphNode>;
  selectedStepNodeId: string | undefined;
  onSelectStep: (nodeId: string) => void;
}) {
  const steps = [...flow.steps].sort((a, b) => a.order - b.order);

  return (
    <ol className="flow-steps">
      {steps.map((step, index) => {
        const node = nodesById.get(step.nodeId);
        return (
          <li key={step.nodeId} className="flow-steps__item">
            <button
              type="button"
              className={
                step.nodeId === selectedStepNodeId
                  ? "flow-steps__card flow-steps__card--selected"
                  : "flow-steps__card"
              }
              onClick={() => onSelectStep(step.nodeId)}
            >
              <span className="flow-steps__order">{index + 1}</span>
              <span className="flow-steps__name">{node?.name ?? step.nodeId}</span>
              <span className="flow-steps__file">{node?.filePath ?? "unknown file"}</span>
            </button>
            {index < steps.length - 1 && (
              <span className="flow-steps__arrow" aria-hidden="true">
                →
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
