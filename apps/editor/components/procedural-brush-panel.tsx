"use client";

import { BIOME_PRESETS, type BiomeType, type ProceduralBrushBlendMode } from "@villages/world";
import { createRandomSeed } from "./procedural-map-modal";

const BIOME_OPTIONS = Object.keys(BIOME_PRESETS) as BiomeType[];

const BLEND_MODES: Array<{ value: ProceduralBrushBlendMode; label: string }> = [
  { value: "add", label: "Add" },
  { value: "carve", label: "Carve" },
  { value: "blend", label: "Blend" },
  { value: "max", label: "Max" },
];

type ProceduralBrushPanelProps = {
  biome: BiomeType;
  blendMode: ProceduralBrushBlendMode;
  effectiveBlendMode: ProceduralBrushBlendMode;
  altPressed: boolean;
  radius: number;
  strength: number;
  seed: string;
  worldSpace: boolean;
  updateWater: boolean;
  paintSurface: boolean;
  onBiomeChange: (biome: BiomeType) => void;
  onBlendModeChange: (blendMode: ProceduralBrushBlendMode) => void;
  onRadiusChange: (radius: number) => void;
  onStrengthChange: (strength: number) => void;
  onSeedChange: (seed: string) => void;
  onWorldSpaceChange: (worldSpace: boolean) => void;
  onUpdateWaterChange: (updateWater: boolean) => void;
  onPaintSurfaceChange: (paintSurface: boolean) => void;
};

/**
 * Toolbar panel for configuring the procedural biome terrain brush (Scenario 3).
 */
export function ProceduralBrushPanel({
  biome,
  blendMode,
  effectiveBlendMode,
  altPressed,
  radius,
  strength,
  seed,
  worldSpace,
  updateWater,
  paintSurface,
  onBiomeChange,
  onBlendModeChange,
  onRadiusChange,
  onStrengthChange,
  onSeedChange,
  onWorldSpaceChange,
  onUpdateWaterChange,
  onPaintSurfaceChange,
}: ProceduralBrushPanelProps) {
  return (
    <div className="compact-panel" data-testid="procedural-brush-panel">
      <div className="panel-row">
        <strong>Procedural Brush</strong>
        <span className="meta">
          {altPressed && effectiveBlendMode !== blendMode
            ? `Alt: ${effectiveBlendMode}`
            : effectiveBlendMode}
        </span>
      </div>

      <label>
        Biome
        <select
          value={biome}
          data-testid="proc-brush-biome"
          onChange={(event) => onBiomeChange(event.target.value as BiomeType)}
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
              data-active={blendMode === item.value}
              data-testid={`proc-brush-mode-${item.value}`}
              onClick={() => onBlendModeChange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <label>
        Radius ({radius}u)
        <input
          type="range"
          min={4}
          max={40}
          step={1}
          value={radius}
          data-testid="proc-brush-radius"
          onChange={(event) => onRadiusChange(Number(event.target.value))}
        />
      </label>

      <label>
        Strength ({Math.round(strength * 100)}%)
        <input
          type="range"
          min={0.1}
          max={1.0}
          step={0.05}
          value={strength}
          data-testid="proc-brush-strength"
          onChange={(event) => onStrengthChange(Number(event.target.value))}
        />
      </label>

      <label>
        Seed
        <div className="proc-seed-row">
          <input
            type="text"
            value={seed}
            data-testid="proc-brush-seed"
            onChange={(event) => onSeedChange(event.target.value)}
          />
          <button
            type="button"
            className="secondary-button"
            data-testid="proc-brush-randomize-seed"
            onClick={() => onSeedChange(createRandomSeed())}
          >
            Randomize
          </button>
        </div>
      </label>

      <div className="proc-checkbox-group">
        <label className="proc-checkbox-row">
          <input
            type="checkbox"
            checked={worldSpace}
            data-testid="proc-brush-world-space"
            onChange={(event) => onWorldSpaceChange(event.target.checked)}
          />
          <span>World-space noise (continuous relief)</span>
        </label>

        <label className="proc-checkbox-row">
          <input
            type="checkbox"
            checked={updateWater}
            data-testid="proc-brush-update-water"
            onChange={(event) => onUpdateWaterChange(event.target.checked)}
          />
          <span>Update water below waterLevel</span>
        </label>

        <label className="proc-checkbox-row">
          <input
            type="checkbox"
            checked={paintSurface}
            data-testid="proc-brush-paint-surface"
            onChange={(event) => onPaintSurfaceChange(event.target.checked)}
          />
          <span>Auto-paint surface materials</span>
        </label>
      </div>

      <p className="meta">`Alt` temporarily inverts Add ↔ Carve.</p>
    </div>
  );
}
