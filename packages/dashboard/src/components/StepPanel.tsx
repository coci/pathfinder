import type { DataAccess, GraphNode } from "@pathfinder/core";

const OPERATION_LABEL: Record<DataAccess["operation"], string> = {
  reads: "Reads",
  writes: "Writes",
  deletes: "Deletes",
};

// Side panel opened by clicking a flow step (SPEC.md §4.7): the node's plain-English
// summary, file location, its callers/callees, and — when the step has a `dataAccess`
// entry (SPEC.md §6 milestone 9) — a "Data touched" section listing the models it
// reads/writes/deletes. SPEC.md describes callers/callees as "quick links... in the
// structural graph" — that graph view doesn't exist until milestone 8, so callers/
// callees render as plain labels here rather than dead links; wiring them up is
// milestone 8 scope, not this one. The same applies to "Data touched" model links.
export function StepPanel({
  node,
  nodesById,
  dataAccess,
}: {
  node: GraphNode;
  nodesById: Map<string, GraphNode>;
  dataAccess?: DataAccess[];
}) {
  const label = (nodeId: string) => nodesById.get(nodeId)?.name ?? nodeId;

  return (
    <aside className="step-panel" aria-label={`Details for ${node.name}`}>
      <h3 className="step-panel__name">{node.name}</h3>
      <p className="step-panel__file">{node.filePath}</p>
      {node.layer && <p className="step-panel__layer">{node.layer}</p>}

      <p className="step-panel__summary">{node.summary ?? "No description yet."}</p>

      {dataAccess && dataAccess.length > 0 && (
        <div className="step-panel__section step-panel__section--data-access">
          <h4>Data touched</h4>
          <ul>
            {dataAccess.map(({ modelId, operation }) => {
              const model = nodesById.get(modelId);
              return (
                <li key={`${modelId}:${operation}`} className={`step-panel__data-access step-panel__data-access--${operation}`}>
                  <span className="step-panel__data-access-op">{OPERATION_LABEL[operation]}</span>{" "}
                  {model?.name ?? modelId}
                  {model?.fields && model.fields.length > 0 && (
                    <span className="step-panel__data-access-fields">
                      {" "}
                      ({model.fields.map((f) => f.name).join(", ")})
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="step-panel__section">
        <h4>Calls</h4>
        {node.calls.length > 0 ? (
          <ul>
            {node.calls.map((id) => (
              <li key={id}>{label(id)}</li>
            ))}
          </ul>
        ) : (
          <p className="step-panel__empty">Nothing.</p>
        )}
      </div>

      <div className="step-panel__section">
        <h4>Called by</h4>
        {node.calledBy.length > 0 ? (
          <ul>
            {node.calledBy.map((id) => (
              <li key={id}>{label(id)}</li>
            ))}
          </ul>
        ) : (
          <p className="step-panel__empty">Nothing (likely an entry point).</p>
        )}
      </div>
    </aside>
  );
}
