"use client";

import type { BiomeType, NoiseAlgorithm } from "@villages/world";
import { BIOME_LABELS, BIOME_OPTIONS, createRandomSeed, sanitizeMapSlug } from "../lib/seed-utils";

export type ProceduralFormState = {
  mapId: string;
  name: string;
  seed: string;
  algorithm: NoiseAlgorithm;
  biome: BiomeType;
  chunkCountX: number;
  chunkCountZ: number;
  waterLevel: number;
  carveRivers: boolean;
  paintSurfaceMaterials: boolean;
};

type FormFieldsProps = {
  form: ProceduralFormState;
  onPatch: (patch: Partial<ProceduralFormState>) => void;
};

export function ProceduralMapModalHeader({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-header">
      <div>
        <p className="eyebrow">World Generator</p>
        <h2 id="proc-modal-title">Generate Procedural Map</h2>
      </div>
      <button
        type="button"
        className="close-button"
        data-testid="close-proc-modal-button"
        aria-label="Close generate map dialog"
        onClick={onClose}
      >
        ✕
      </button>
    </div>
  );
}

export function ProceduralMapIdentityFields({ form, onPatch }: FormFieldsProps) {
  return (
    <>
      <label>
        Map ID (slug)
        <input
          type="text"
          value={form.mapId}
          data-testid="proc-map-id"
          placeholder="procedural-world"
          onChange={(event) => onPatch({ mapId: event.target.value })}
          onBlur={() => {
            const cleaned = sanitizeMapSlug(form.mapId);
            if (cleaned) {
              onPatch({ mapId: cleaned });
            }
          }}
        />
      </label>

      <label>
        Display Name
        <input
          type="text"
          value={form.name}
          data-testid="proc-map-name"
          placeholder="Procedural World"
          onChange={(event) => onPatch({ name: event.target.value })}
        />
      </label>

      <label className="proc-span-2">
        Seed
        <div className="proc-seed-row">
          <input
            type="text"
            value={form.seed}
            data-testid="proc-map-seed"
            placeholder="1337 or seed phrase"
            onChange={(event) => onPatch({ seed: event.target.value })}
          />
          <button
            type="button"
            className="secondary-button"
            data-testid="proc-map-randomize-seed"
            onClick={() => onPatch({ seed: createRandomSeed() })}
          >
            Randomize
          </button>
        </div>
      </label>
    </>
  );
}

export function ProceduralMapTerrainFields({ form, onPatch }: FormFieldsProps) {
  return (
    <>
      <label>
        Noise Algorithm
        <select
          value={form.algorithm}
          data-testid="proc-map-algorithm"
          onChange={(event) => onPatch({ algorithm: event.target.value as NoiseAlgorithm })}
        >
          <option value="simplex">Simplex 2D</option>
          <option value="perlin">Perlin 2D</option>
        </select>
      </label>

      <label>
        Biome Preset
        <select
          value={form.biome}
          data-testid="proc-map-biome"
          onChange={(event) => onPatch({ biome: event.target.value as BiomeType })}
        >
          {BIOME_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {BIOME_LABELS[option]}
            </option>
          ))}
        </select>
      </label>

      <label>
        Chunks X (1–4)
        <input
          type="number"
          min={1}
          max={4}
          step={1}
          value={form.chunkCountX}
          data-testid="proc-map-count-x"
          onChange={(event) => onPatch({ chunkCountX: Number(event.target.value) })}
        />
      </label>

      <label>
        Chunks Z (1–4)
        <input
          type="number"
          min={1}
          max={4}
          step={1}
          value={form.chunkCountZ}
          data-testid="proc-map-count-z"
          onChange={(event) => onPatch({ chunkCountZ: Number(event.target.value) })}
        />
      </label>

      <label className="proc-span-2">
        Water Level ({form.waterLevel.toFixed(1)})
        <div className="proc-range-pair">
          <input
            type="range"
            min={-4}
            max={12}
            step={0.2}
            value={form.waterLevel}
            onChange={(event) => onPatch({ waterLevel: Number(event.target.value) })}
          />
          <input
            type="number"
            step={0.1}
            value={form.waterLevel}
            data-testid="proc-map-water-level"
            onChange={(event) => onPatch({ waterLevel: Number(event.target.value) })}
          />
        </div>
      </label>
    </>
  );
}

export function ProceduralMapCheckboxes({ form, onPatch }: FormFieldsProps) {
  return (
    <div className="proc-checkbox-group">
      <label className="proc-checkbox-row">
        <input
          type="checkbox"
          checked={form.carveRivers}
          data-testid="proc-map-carve-rivers"
          onChange={(event) => onPatch({ carveRivers: event.target.checked })}
        />
        <span>Carve winding river channels</span>
      </label>

      <label className="proc-checkbox-row">
        <input
          type="checkbox"
          checked={form.paintSurfaceMaterials}
          data-testid="proc-map-paint-surface"
          onChange={(event) => onPatch({ paintSurfaceMaterials: event.target.checked })}
        />
        <span>Auto-paint elevation &amp; slope surface materials</span>
      </label>
    </div>
  );
}
