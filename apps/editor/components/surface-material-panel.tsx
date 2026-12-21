"use client";

import { SURFACE_MATERIALS } from "@villages/shared";
import { getSurfaceMaterialName } from "../lib/surface-utils";
import type { EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type SurfaceMaterialPanelProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
};

/**
 * Palette and brush settings panel for surface material painting.
 */
export function SurfaceMaterialPanel({ store, snapshot }: SurfaceMaterialPanelProps) {
  const { surfaceMaterial, brushRadius, surfaceOpacity, surfaceHardness } = snapshot;
  const shiftPressed = snapshot.modifiers.shiftPressed;

  return (
    <div className="compact-panel" data-testid="surface-panel">
      <div className="panel-row">
        <strong>Surface Materials</strong>
        <span className="meta">
          {shiftPressed ? "Meadow (Shift)" : getSurfaceMaterialName(surfaceMaterial)}
        </span>
      </div>
      <div className="surface-palette-grid">
        {SURFACE_MATERIALS.map((mat) => (
          <button
            key={mat.id}
            className="palette-button"
            data-active={!shiftPressed && surfaceMaterial === mat.id}
            data-testid={`surface-material-${mat.name.toLowerCase()}`}
            onClick={() => store.setBrushSettings({ surfaceMaterial: mat.id })}
          >
            <span className="material-swatch" style={{ backgroundColor: mat.color }} />
            <span>{mat.name}</span>
          </button>
        ))}
      </div>
      <label>
        Brush Radius ({brushRadius})
        <input
          type="range"
          min="0"
          max="6"
          value={brushRadius}
          onChange={(event) => store.setBrushSettings({ brushRadius: Number(event.target.value) })}
        />
      </label>
      <label>
        Opacity ({Math.round(surfaceOpacity * 100)}%)
        <input
          type="range"
          min="0.1"
          max="1.0"
          step="0.05"
          value={surfaceOpacity}
          onChange={(event) =>
            store.setBrushSettings({ surfaceOpacity: Number(event.target.value) })
          }
        />
      </label>
      <label>
        Hardness ({Math.round(surfaceHardness * 100)}%)
        <input
          type="range"
          min="0.1"
          max="1.0"
          step="0.05"
          value={surfaceHardness}
          onChange={(event) =>
            store.setBrushSettings({ surfaceHardness: Number(event.target.value) })
          }
        />
      </label>
      <p className="meta">
        {shiftPressed
          ? "Shift held: Erasing to meadow."
          : "Hold `Shift` or select Grass to erase to meadow."}
      </p>
    </div>
  );
}
