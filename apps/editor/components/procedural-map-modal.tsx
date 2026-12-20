"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { MapAsset } from "@villages/shared";
import {
  BIOME_PRESETS,
  generateProceduralMap,
  type BiomeType,
  type NoiseAlgorithm,
} from "@villages/world";

const BIOME_OPTIONS = Object.keys(BIOME_PRESETS) as BiomeType[];

const BIOME_LABELS: Record<BiomeType, string> = {
  plains: "Plains",
  hills: "Hills",
  mountains: "Mountains",
  plateau: "Plateau",
  mesa: "Mesa",
  valley: "Valley",
  river: "River",
  mixed: "Mixed Continents",
};

type ProceduralMapModalProps = {
  open: boolean;
  dirty: boolean;
  onClose: () => void;
  onGenerate: (map: MapAsset, meta: { seed: string; biome: BiomeType }) => void;
};

/**
 * Normalizes a user-provided map identifier into a URL-safe lowercase slug.
 */
function sanitizeMapSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Parses integer seed strings into numbers so numeric defaults match engine presets,
 * while preserving alphanumeric strings for named seeds.
 */
export function parseProceduralSeed(seedText: string): number | string {
  const trimmed = seedText.trim();
  if (trimmed.length === 0) {
    return 1337;
  }
  if (/^-?\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (Number.isSafeInteger(numeric)) {
      return numeric;
    }
  }
  return trimmed;
}

/**
 * Generates a fresh 6-digit random seed string for procedural generation inputs.
 */
export function createRandomSeed(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Modal dialog for configuring and generating a brand new procedural multi-chunk MapAsset.
 */
export function ProceduralMapModal({ open, dirty, onClose, onGenerate }: ProceduralMapModalProps) {
  const [mapId, setMapId] = useState("procedural-world");
  const [name, setName] = useState("Procedural World");
  const [seed, setSeed] = useState("1337");
  const [algorithm, setAlgorithm] = useState<NoiseAlgorithm>("simplex");
  const [biome, setBiome] = useState<BiomeType>("mixed");
  const [chunkCountX, setChunkCountX] = useState(2);
  const [chunkCountZ, setChunkCountZ] = useState(2);
  const [waterLevel, setWaterLevel] = useState(0.6);
  const [carveRivers, setCarveRivers] = useState(true);
  const [paintSurfaceMaterials, setPaintSurfaceMaterials] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const sanitizedId = sanitizeMapSlug(mapId);
    if (!sanitizedId) {
      setError("Map ID must contain at least one letter or digit.");
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Display name cannot be empty.");
      return;
    }

    if (!Number.isInteger(chunkCountX) || chunkCountX < 1 || chunkCountX > 4) {
      setError("Chunks X must be an integer between 1 and 4.");
      return;
    }

    if (!Number.isInteger(chunkCountZ) || chunkCountZ < 1 || chunkCountZ > 4) {
      setError("Chunks Z must be an integer between 1 and 4.");
      return;
    }

    if (!Number.isFinite(waterLevel)) {
      setError("Water level must be a valid number.");
      return;
    }

    try {
      const parsedSeed = parseProceduralSeed(seed);
      const nextMap = generateProceduralMap({
        mapId: sanitizedId,
        name: trimmedName,
        seed: parsedSeed,
        algorithm,
        biome,
        chunkCountX,
        chunkCountZ,
        waterLevel,
        carveRivers,
        paintSurfaceMaterials,
      });
      setMapId(sanitizedId);
      onGenerate(nextMap, { seed: String(parsedSeed), biome });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate procedural map.");
    }
  };

  return (
    <div className="procedural-modal-backdrop" data-testid="procedural-map-modal" onClick={onClose}>
      <div
        className="procedural-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="proc-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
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

        <form className="procedural-modal-body" onSubmit={handleSubmit}>
          {dirty ? (
            <div className="proc-warning" role="alert" data-testid="proc-map-dirty-warning">
              Unsaved changes to the current map will be replaced.
            </div>
          ) : null}

          {error ? (
            <div className="proc-error" role="alert" data-testid="proc-map-error">
              {error}
            </div>
          ) : null}

          <div className="proc-form-grid">
            <label>
              Map ID (slug)
              <input
                type="text"
                value={mapId}
                data-testid="proc-map-id"
                placeholder="procedural-world"
                onChange={(event) => setMapId(event.target.value)}
                onBlur={() => {
                  const cleaned = sanitizeMapSlug(mapId);
                  if (cleaned) {
                    setMapId(cleaned);
                  }
                }}
              />
            </label>

            <label>
              Display Name
              <input
                type="text"
                value={name}
                data-testid="proc-map-name"
                placeholder="Procedural World"
                onChange={(event) => setName(event.target.value)}
              />
            </label>

            <label className="proc-span-2">
              Seed
              <div className="proc-seed-row">
                <input
                  type="text"
                  value={seed}
                  data-testid="proc-map-seed"
                  placeholder="1337 or seed phrase"
                  onChange={(event) => setSeed(event.target.value)}
                />
                <button
                  type="button"
                  className="secondary-button"
                  data-testid="proc-map-randomize-seed"
                  onClick={() => setSeed(createRandomSeed())}
                >
                  Randomize
                </button>
              </div>
            </label>

            <label>
              Noise Algorithm
              <select
                value={algorithm}
                data-testid="proc-map-algorithm"
                onChange={(event) => setAlgorithm(event.target.value as NoiseAlgorithm)}
              >
                <option value="simplex">Simplex 2D</option>
                <option value="perlin">Perlin 2D</option>
              </select>
            </label>

            <label>
              Biome Preset
              <select
                value={biome}
                data-testid="proc-map-biome"
                onChange={(event) => setBiome(event.target.value as BiomeType)}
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
                value={chunkCountX}
                data-testid="proc-map-count-x"
                onChange={(event) => setChunkCountX(Number(event.target.value))}
              />
            </label>

            <label>
              Chunks Z (1–4)
              <input
                type="number"
                min={1}
                max={4}
                step={1}
                value={chunkCountZ}
                data-testid="proc-map-count-z"
                onChange={(event) => setChunkCountZ(Number(event.target.value))}
              />
            </label>

            <label className="proc-span-2">
              Water Level ({waterLevel.toFixed(1)})
              <div className="proc-range-pair">
                <input
                  type="range"
                  min={-4}
                  max={12}
                  step={0.2}
                  value={waterLevel}
                  onChange={(event) => setWaterLevel(Number(event.target.value))}
                />
                <input
                  type="number"
                  step={0.1}
                  value={waterLevel}
                  data-testid="proc-map-water-level"
                  onChange={(event) => setWaterLevel(Number(event.target.value))}
                />
              </div>
            </label>
          </div>

          <div className="proc-checkbox-group">
            <label className="proc-checkbox-row">
              <input
                type="checkbox"
                checked={carveRivers}
                data-testid="proc-map-carve-rivers"
                onChange={(event) => setCarveRivers(event.target.checked)}
              />
              <span>Carve winding river channels</span>
            </label>

            <label className="proc-checkbox-row">
              <input
                type="checkbox"
                checked={paintSurfaceMaterials}
                data-testid="proc-map-paint-surface"
                onChange={(event) => setPaintSurfaceMaterials(event.target.checked)}
              />
              <span>Auto-paint elevation &amp; slope surface materials</span>
            </label>
          </div>

          <div className="procedural-modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button" data-testid="proc-map-submit">
              Generate World ({chunkCountX}×{chunkCountZ})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
