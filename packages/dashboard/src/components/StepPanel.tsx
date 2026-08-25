import type { GraphNode } from "@pathfinder/core";

// Side panel opened by clicking a flow step (SPEC.md §4.7): the node's plain-English
// summary, file location, and its callers/callees. SPEC.md describes these as "quick
// links... in the structural graph" — that graph view doesn't exist until milestone 8,
// so callers/callees render as plain labels here rather than dead links; wiring them up
// is milestone 8 scope, not this one.
export function StepPanel({ node, nodesById }: { node: GraphNode; nodesById: Map<string, GraphNode> }) {
  const label = (nodeId: string) => nodesById.get(nodeId)?.name ?? nodeId;

  return (
    <aside className="step-panel" aria-label={`Details for ${node.name}`}>
      <h3 className="step-panel__name">{node.name}</h3>
      <p className="step-panel__file">{node.filePath}</p>
      {node.layer && <p className="step-panel__layer">{node.layer}</p>}

      <p className="step-panel__summary">{node.summary ?? "No description yet."}</p>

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
