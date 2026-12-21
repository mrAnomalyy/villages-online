"use client";

import type { BiomeType, ProceduralBrushBlendMode } from "@villages/world";
import { BIOME_OPTIONS, createRandomSeed } from "../lib/seed-utils";
import type { EditorSnapshot, ProcBrushConfig } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

const BLEND_MODES: Array<{ value: ProceduralBrushBlendMode; label: string }> = [
  { value: "add", label: "Add" },
  { value: "carve", label: "Carve" },
  { value: "blend", label: "Blend" },
  { value: "max", label: "Max" },
];

type ProceduralBrushPanelProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
};

function ProcBrushSlidersAndSeed({
  config,
  onChange,
}: {
  config: ProcBrushConfig;
  onChange: (patch: Partial<ProcBrushConfig>) => void;
}) {
  return (
    <>
      <label>
        Radius ({config.radius}u)
        <input
          type="range"
          min={4}
          max={40}
          step={1}
          value={config.radius}
          data-testid="proc-brush-radius"
          onChange={(event) => onChange({ radius: Number(event.target.value) })}
        />
      </label>

      <label>
        Strength ({Math.round(config.strength * 100)}%)
        <input
          type="range"
          min={0.1}
          max={1.0}
          step={0.05}
          value={config.strength}
          data-testid="proc-brush-strength"
          onChange={(event) => onChange({ strength: Number(event.target.value) })}
        />
      </label>

      <label>
        Seed
        <div className="proc-seed-row">
          <input
            type="text"
            value={config.seed}
            data-testid="proc-brush-seed"
            onChange={(event) => onChange({ seed: event.target.value })}
          />
          <button
            type="button"
            className="secondary-button"
            data-testid="proc-brush-randomize-seed"
            onClick={() => onChange({ seed: createRandomSeed() })}
          >
            Randomize
          </button>
        </div>
      </label>
    </>
  );
}

function ProcBrushOptions({
  config,
  onChange,
}: {
  config: ProcBrushConfig;
  onChange: (patch: Partial<ProcBrushConfig>) => void;
}) {
  return (
    <div className="proc-checkbox-group">
      <label className="proc-checkbox-row">
        <input
          type="checkbox"
          checked={config.worldSpace}
          data-testid="proc-brush-world-space"
          onChange={(event) => onChange({ worldSpace: event.target.checked })}
        />
        <span>World-space noise (continuous relief)</span>
      </label>

      <label className="proc-checkbox-row">
        <input
          type="checkbox"
          checked={config.updateWater}
          data-testid="proc-brush-update-water"
          onChange={(event) => onChange({ updateWater: event.target.checked })}
        />
        <span>Update water below waterLevel</span>
      </label>

      <label className="proc-checkbox-row">
        <input
          type="checkbox"
          checked={config.paintSurface}
          data-testid="proc-brush-paint-surface"
          onChange={(event) => onChange({ paintSurface: event.target.checked })}
        />
        <span>Auto-paint surface materials</span>
      </label>
    </div>
  );
}

/**
 * Toolbar panel for configuring the procedural biome terrain brush (Scenario 3).
 */
export function ProceduralBrushPanel({ store, snapshot }: ProceduralBrushPanelProps) {
  const config = snapshot.procBrushConfig;
  const effectiveBlendMode = snapshot.effectiveProcBlendMode;
  const altPressed = snapshot.modifiers.altPressed;
  const updateConfig = (patch: Partial<ProcBrushConfig>) => store.setProcBrushConfig(patch);

  return (
    <div className="compact-panel" data-testid="procedural-brush-panel">
      <div className="panel-row">
        <strong>Procedural Brush</strong>
        <span className="meta">
          {altPressed && effectiveBlendMode !== config.blendMode
            ? `Alt: ${effectiveBlendMode}`
            : effectiveBlendMode}
        </span>
      </div>

      <label>
        Biome
        <select
          value={config.biome}
          data-testid="proc-brush-biome"
          onChange={(event) => updateConfig({ biome: event.target.value as BiomeType })}
        >
          {BIOME_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className="proc-field-label">Blend Mode</span>
        <div className="segmented proc-blend-segmented">
          {BLEND_MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              data-active={config.blendMode === item.value}
              data-testid={`proc-brush-mode-${item.value}`}
              onClick={() => updateConfig({ blendMode: item.value })}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ProcBrushSlidersAndSeed config={config} onChange={updateConfig} />
      <ProcBrushOptions config={config} onChange={updateConfig} />

      <p className="meta">`Alt` temporarily inverts Add ↔ Carve.</p>
    </div>
  );
}
