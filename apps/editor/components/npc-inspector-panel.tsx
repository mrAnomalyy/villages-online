"use client";

import type { MapNpcDefinition, NpcBehavior } from "@villages/shared";
import type { EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type NpcInspectorPanelProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
};

function SelectedNpcEditor({
  npc,
  npcClickMode,
  store,
}: {
  npc: MapNpcDefinition;
  npcClickMode: "move" | "patrol";
  store: MapEditorStore;
}) {
  return (
    <div className="npc-editor">
      <label>
        Label
        <input
          value={npc.label}
          onChange={(event) => store.updateSelectedNpcLabel(event.target.value)}
        />
      </label>
      <label>
        Behavior
        <select
          value={npc.behavior.type}
          onChange={(event) =>
            store.updateSelectedNpcBehavior(event.target.value as NpcBehavior["type"])
          }
        >
          <option value="standing">standing</option>
          <option value="patrol">patrol</option>
          <option value="wandering">wandering</option>
        </select>
      </label>
      {npc.behavior.type === "wandering" ? (
        <label>
          Radius
          <input
            type="number"
            min="1"
            max="20"
            value={npc.behavior.radius}
            onChange={(event) => store.updateSelectedNpcWanderRadius(Number(event.target.value))}
          />
        </label>
      ) : null}
      <div className="segmented">
        <button
          data-active={npcClickMode === "move"}
          onClick={() => store.setBrushSettings({ npcClickMode: "move" })}
        >
          Move
        </button>
        <button
          data-active={npcClickMode === "patrol"}
          onClick={() => store.setBrushSettings({ npcClickMode: "patrol" })}
        >
          Patrol
        </button>
      </div>
      {npc.behavior.type === "patrol" ? (
        <div className="point-list">
          {npc.behavior.points.map((point, index) => (
            <div key={`${point.x}-${point.z}-${index}`} className="point-row">
              <span>
                {index + 1}. {point.x.toFixed(1)}, {point.z.toFixed(1)}
              </span>
              <button onClick={() => store.removeSelectedNpcPatrolPoint(index)}>Remove</button>
            </div>
          ))}
        </div>
      ) : null}
      <button className="danger-button" onClick={() => store.deleteSelectedNpc()}>
        Delete NPC
      </button>
    </div>
  );
}

/**
 * NPC list and selected NPC behavior/patrol inspector.
 */
export function NpcInspectorPanel({ store, snapshot }: NpcInspectorPanelProps) {
  const npcs = snapshot.map?.npcs ?? [];

  return (
    <div className="compact-panel">
      <div className="panel-row">
        <strong>NPCs</strong>
        <button onClick={() => store.createNpc()}>New</button>
      </div>
      <div className="npc-list npc-list-compact">
        {npcs.map((npc) => (
          <button
            key={npc.id}
            className="npc-row"
            data-active={snapshot.selectedNpcId === npc.id}
            onClick={() => store.selectNpc(npc.id)}
          >
            <span>{npc.label}</span>
            <small>{npc.behavior.type}</small>
          </button>
        ))}
      </div>
      {snapshot.selectedNpc ? (
        <SelectedNpcEditor
          npc={snapshot.selectedNpc}
          npcClickMode={snapshot.npcClickMode}
          store={store}
        />
      ) : null}
    </div>
  );
}
