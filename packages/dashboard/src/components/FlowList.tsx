import type { Flow } from "@pathfinder/core";

// Primary view's left sidebar (SPEC.md §4.7): lists all flows by name, selecting one
// drives the main step-diagram view.
export function FlowList({
  flows,
  selectedFlowId,
  onSelect,
}: {
  flows: Flow[];
  selectedFlowId: string | undefined;
  onSelect: (flowId: string) => void;
}) {
  return (
    <nav className="flow-list" aria-label="Flows">
      <h2 className="flow-list__heading">Flows</h2>
      <ul>
        {flows.map((flow) => (
          <li key={flow.id}>
            <button
              type="button"
              className={flow.id === selectedFlowId ? "flow-list__item flow-list__item--selected" : "flow-list__item"}
              onClick={() => onSelect(flow.id)}
              aria-current={flow.id === selectedFlowId}
            >
              {flow.name}
            </button>
          </li>
        ))}
      </ul>
      {flows.length === 0 && <p className="flow-list__empty">No flows detected yet.</p>}
    </nav>
  );
}
