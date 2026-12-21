"use client";

import type { BiomeType } from "@villages/world";
import { BIOME_OPTIONS, createRandomSeed } from "../lib/seed-utils";
import type { ChunkGenConfig, EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type ChunkPanelProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
};

function ProceduralChunkControls({
  config,
  onChange,
}: {
  config: ChunkGenConfig;
  onChange: (patch: Partial<ChunkGenConfig>) => void;
}) {
  return (
    <div className="proc-chunk-controls">
      <label>
        Biome
        <select
          value={config.biome}
          data-testid="chunk-proc-biome"
          onChange={(event) => onChange({ biome: event.target.value as BiomeType })}
        >
          {BIOME_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <label>
        Seed
        <div className="proc-seed-row">
          <input
            type="text"
            value={config.seed}
            data-testid="chunk-proc-seed"
            onChange={(event) => onChange({ seed: event.target.value })}
          />
          <button
            type="button"
            className="secondary-button"
            onClick={() => onChange({ seed: createRandomSeed() })}
          >
            Randomize
          </button>
        </div>
      </label>
      <label>
        Edge Blend ({config.edgeBlendCells} cells)
        <input
          type="range"
          min={0}
          max={16}
          step={1}
          value={config.edgeBlendCells}
          data-testid="chunk-edge-blend"
          onChange={(event) => onChange({ edgeBlendCells: Number(event.target.value) })}
        />
      </label>
    </div>
  );
}

/**
 * Chunk expansion, procedural regeneration, and removal controls.
 */
export function ChunkPanel({ store, snapshot }: ChunkPanelProps) {
  const { map, selectedChunkId, selectedChunk, chunkConfig } = snapshot;
  const chunkCount = map?.chunks.length ?? 0;

  return (
    <div className="compact-panel">
      <div className="panel-row">
        <strong>Chunk</strong>
        <span className="meta">{selectedChunkId ?? "none"}</span>
      </div>
      <div className="segmented">
        <button
          type="button"
          data-active={chunkConfig.source === "flat"}
          data-testid="chunk-source-flat"
          onClick={() => store.setChunkConfig({ source: "flat" })}
        >
          Flat
        </button>
        <button
          type="button"
          data-active={chunkConfig.source === "procedural"}
          data-testid="chunk-source-procedural"
          onClick={() => store.setChunkConfig({ source: "procedural" })}
        >
          Procedural
        </button>
      </div>
      {chunkConfig.source === "procedural" ? (
        <ProceduralChunkControls
          config={chunkConfig}
          onChange={(patch) => store.setChunkConfig(patch)}
        />
      ) : null}
      <div className="chunk-grid">
        <button type="button" disabled={!selectedChunk} onClick={() => store.expandChunk(0, -1)}>
          North
        </button>
        <button type="button" disabled={!selectedChunk} onClick={() => store.expandChunk(-1, 0)}>
          West
        </button>
        <button type="button" disabled={!selectedChunk} onClick={() => store.expandChunk(1, 0)}>
          East
        </button>
        <button type="button" disabled={!selectedChunk} onClick={() => store.expandChunk(0, 1)}>
          South
        </button>
      </div>
      <button
        type="button"
        className="secondary-button"
        data-testid="regenerate-chunk"
        disabled={!selectedChunk}
        onClick={() => store.regenerateSelectedChunk()}
      >
        Regenerate Chunk
      </button>
      <button
        type="button"
        className="danger-button"
        disabled={!selectedChunk || chunkCount <= 1}
        onClick={() => store.removeSelectedChunk()}
      >
        Remove
      </button>
    </div>
  );
}
