"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { MapAsset } from "@villages/shared";
import { generateProceduralMap, type BiomeType } from "@villages/world";
import { parseProceduralSeed, sanitizeMapSlug } from "../lib/seed-utils";
import {
  ProceduralMapCheckboxes,
  ProceduralMapIdentityFields,
  ProceduralMapModalHeader,
  ProceduralMapTerrainFields,
  type ProceduralFormState,
} from "./procedural-map-fields";

type ProceduralMapModalProps = {
  open: boolean;
  dirty: boolean;
  onClose: () => void;
  onGenerate: (map: MapAsset, meta: { seed: string; biome: BiomeType }) => void;
};

const INITIAL_FORM_STATE: ProceduralFormState = {
  mapId: "procedural-world",
  name: "Procedural World",
  seed: "1337",
  algorithm: "simplex",
  biome: "mixed",
  chunkCountX: 2,
  chunkCountZ: 2,
  waterLevel: 0.6,
  carveRivers: true,
  paintSurfaceMaterials: true,
};

function validateForm(form: ProceduralFormState): string | null {
  if (!sanitizeMapSlug(form.mapId)) {
    return "Map ID must contain at least one letter or digit.";
  }
  if (!form.name.trim()) {
    return "Display name cannot be empty.";
  }
  const validX =
    Number.isInteger(form.chunkCountX) && form.chunkCountX >= 1 && form.chunkCountX <= 4;
  if (!validX) {
    return "Chunks X must be an integer between 1 and 4.";
  }
  const validZ =
    Number.isInteger(form.chunkCountZ) && form.chunkCountZ >= 1 && form.chunkCountZ <= 4;
  if (!validZ) {
    return "Chunks Z must be an integer between 1 and 4.";
  }
  if (!Number.isFinite(form.waterLevel)) {
    return "Water level must be a valid number.";
  }
  return null;
}

function buildGeneratedMap(form: ProceduralFormState): {
  map: MapAsset;
  sanitizedId: string;
  seedText: string;
} {
  const sanitizedId = sanitizeMapSlug(form.mapId);
  const parsedSeed = parseProceduralSeed(form.seed);
  const map = generateProceduralMap({
    mapId: sanitizedId,
    name: form.name.trim(),
    seed: parsedSeed,
    algorithm: form.algorithm,
    biome: form.biome,
    chunkCountX: form.chunkCountX,
    chunkCountZ: form.chunkCountZ,
    waterLevel: form.waterLevel,
    carveRivers: form.carveRivers,
    paintSurfaceMaterials: form.paintSurfaceMaterials,
  });
  return { map, sanitizedId, seedText: String(parsedSeed) };
}

/**
 * Modal dialog for configuring and generating a brand new procedural multi-chunk MapAsset.
 */
export function ProceduralMapModal({ open, dirty, onClose, onGenerate }: ProceduralMapModalProps) {
  const [form, setForm] = useState<ProceduralFormState>(INITIAL_FORM_STATE);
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

  const patchForm = (patch: Partial<ProceduralFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);

    try {
      const result = buildGeneratedMap(form);
      patchForm({ mapId: result.sanitizedId });
      onGenerate(result.map, { seed: result.seedText, biome: form.biome });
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
        <ProceduralMapModalHeader onClose={onClose} />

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
            <ProceduralMapIdentityFields form={form} onPatch={patchForm} />
            <ProceduralMapTerrainFields form={form} onPatch={patchForm} />
          </div>

          <ProceduralMapCheckboxes form={form} onPatch={patchForm} />

          <div className="procedural-modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button" data-testid="proc-map-submit">
              Generate World ({form.chunkCountX}×{form.chunkCountZ})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
