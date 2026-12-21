"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { EditorHotkeyController } from "../controllers/editor-hotkey-controller";
import { type EditorSnapshot } from "../store/map-editor-state";
import { MapEditorStore } from "../store/map-editor-store";
import { ChunkPanel } from "./chunk-panel";
import { CloudMapsModal } from "./cloud-maps-modal";
import { CompassOverlay } from "./compass-overlay";
import { EditorCanvas } from "./editor-canvas";
import { EditorToolbar } from "./editor-toolbar";
import { NpcInspectorPanel } from "./npc-inspector-panel";
import { ProceduralBrushPanel } from "./procedural-brush-panel";
import { ProceduralMapModal } from "./procedural-map-modal";
import { SurfaceMaterialPanel } from "./surface-material-panel";

function BrushSettingsPanel({
  store,
  snapshot,
}: {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
}) {
  return (
    <div className="compact-panel">
      <div className="panel-row">
        <strong>Brush</strong>
        <span className="meta">{snapshot.modifiers.spacePressed ? "Panning" : "Editing"}</span>
      </div>
      <label>
        Radius
        <input
          type="range"
          min="0"
          max="4"
          value={snapshot.brushRadius}
          onChange={(event) => store.setBrushSettings({ brushRadius: Number(event.target.value) })}
        />
      </label>
      <label>
        Intensity
        <input
          type="range"
          min="1"
          max="4"
          value={snapshot.brushIntensity}
          onChange={(event) =>
            store.setBrushSettings({ brushIntensity: Number(event.target.value) })
          }
        />
      </label>
      <div className="segmented">
        <button
          data-active={snapshot.terrainDelta === 1}
          onClick={() => store.setBrushSettings({ terrainDelta: 1 })}
        >
          Raise
        </button>
        <button
          data-active={snapshot.terrainDelta === -1}
          onClick={() => store.setBrushSettings({ terrainDelta: -1 })}
        >
          Lower
        </button>
      </div>
      <p className="meta">
        Hold `Alt` to invert temporarily.{" "}
        {snapshot.effectiveTerrainDelta > 0 ? "Currently raising." : "Currently lowering."}
      </p>
      <div className="segmented">
        <button
          data-active={snapshot.paintWaterValue}
          onClick={() => store.setBrushSettings({ paintWaterValue: true })}
        >
          Paint Water
        </button>
        <button
          data-active={!snapshot.paintWaterValue}
          onClick={() => store.setBrushSettings({ paintWaterValue: false })}
        >
          Clear Water
        </button>
      </div>
    </div>
  );
}

function HotkeyLegendPanel() {
  return (
    <div className="compact-panel hotkey-panel">
      <strong>Hotkeys</strong>
      <div className="hotkey-grid">
        <span>`Q` terrain</span>
        <span>`E` water</span>
        <span>`R` surface</span>
        <span>`B` proc brush</span>
        <span>`C` chunks</span>
        <span>`N` NPC</span>
        <span>`WASD` pan</span>
        <span>`Space` pan</span>
        <span>`Alt` invert</span>
        <span>`Shift` erase</span>
        <span>`⌘Z` undo</span>
        <span>`⇧⌘Z` redo</span>
      </div>
    </div>
  );
}

/**
 * Top-level client shell binding MapEditorStore and EditorHotkeyController to editor panels.
 */
export function MapEditorShell() {
  const [store] = useState(() => new MapEditorStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    const hotkeys = new EditorHotkeyController(store);
    void store.loadInitialMap();
    return () => {
      hotkeys.dispose();
    };
  }, [store]);

  if (!snapshot.map) {
    return (
      <main className="editor-page">
        <section className="loading-card">{snapshot.status}</section>
      </main>
    );
  }

  return (
    <main className="editor-page">
      <section className="canvas-panel canvas-panel-full">
        <EditorToolbar store={store} snapshot={snapshot}>
          {snapshot.mode === "surface" ? (
            <SurfaceMaterialPanel store={store} snapshot={snapshot} />
          ) : null}
          {snapshot.mode === "proc_brush" ? (
            <ProceduralBrushPanel store={store} snapshot={snapshot} />
          ) : null}
          <ChunkPanel store={store} snapshot={snapshot} />
          <BrushSettingsPanel store={store} snapshot={snapshot} />
          <NpcInspectorPanel store={store} snapshot={snapshot} />
          <HotkeyLegendPanel />
        </EditorToolbar>

        <CompassOverlay
          cameraHeading={snapshot.cameraHeading}
          headingLabel={snapshot.headingLabel}
        />

        <EditorCanvas store={store} snapshot={snapshot} map={snapshot.map} />

        <div className="legend legend-overlay">
          <span>Hold left mouse to keep painting. Mouse wheel only zooms the canvas.</span>
          <span>
            `WASD` pans anytime. `Space` + drag also pans. NPC mode still clicks to move or add
            patrol points.
          </span>
        </div>

        <ProceduralMapModal
          open={snapshot.generateModalOpen}
          dirty={snapshot.dirty}
          onClose={() => store.setUiState({ generateModalOpen: false })}
          onGenerate={(nextMap, meta) => store.applyGeneratedMap(nextMap, meta)}
        />

        <CloudMapsModal store={store} snapshot={snapshot} />
      </section>
    </main>
  );
}
