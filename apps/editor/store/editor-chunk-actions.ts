import type { MapAsset, TerrainChunkDTO } from "@villages/shared";
import {
  addChunk,
  addProceduralChunk,
  getChunkById,
  regenerateProceduralChunk,
  removeChunk,
  type EditorTransaction,
} from "@villages/world";
import { parseProceduralSeed } from "../lib/seed-utils";
import type { ChunkGenConfig } from "./map-editor-state";

export type ChunkActionResult = {
  map?: MapAsset;
  selectedChunkId?: string | null;
  status: string;
  dirty?: boolean;
  transaction?: EditorTransaction;
};

/**
 * Encapsulates chunk expansion, procedural regeneration, and removal operations.
 */
export class EditorChunkActions {
  public expandChunk(
    map: MapAsset,
    selectedChunk: TerrainChunkDTO,
    config: ChunkGenConfig,
    delta: { dx: number; dz: number }
  ): ChunkActionResult {
    const targetX = selectedChunk.x + delta.dx;
    const targetZ = selectedChunk.z + delta.dz;
    const targetId = `${targetX}:${targetZ}`;

    const alreadyExists = map.chunks.some(
      (chunk) => chunk.id === targetId || (chunk.x === targetX && chunk.z === targetZ)
    );
    if (alreadyExists) {
      return {
        selectedChunkId: targetId,
        status: `Selected existing chunk ${targetId}.`,
      };
    }

    const next = this.buildAddedChunkMap(map, targetX, targetZ, config);
    const added = next.chunks.find((chunk) => chunk.x === targetX && chunk.z === targetZ);
    const isProc = config.source === "procedural";

    return {
      map: next,
      selectedChunkId: targetId,
      dirty: true,
      status: isProc
        ? `Added procedural chunk ${targetId} (${config.biome}).`
        : `Added flat chunk ${targetId}.`,
      transaction: added
        ? {
            type: "add_chunk",
            chunk: added,
            previousBounds: map.bounds,
            newBounds: next.bounds,
            description: isProc
              ? `Add procedural chunk ${added.id} (${config.biome})`
              : `Add chunk ${added.id}`,
          }
        : undefined,
    };
  }

  public regenerateChunk(
    map: MapAsset,
    selectedChunk: TerrainChunkDTO,
    config: ChunkGenConfig
  ): ChunkActionResult {
    const next = regenerateProceduralChunk(map, selectedChunk.id, {
      biome: config.biome,
      seed: parseProceduralSeed(config.seed),
      waterLevel: map.waterLevel,
      edgeBlendCells: config.edgeBlendCells,
      paintSurfaceMaterials: true,
    });
    const newChunk = getChunkById(next, selectedChunk.id);

    return {
      map: next,
      dirty: true,
      status: `Regenerated chunk ${selectedChunk.id} (${config.biome}).`,
      transaction: newChunk
        ? {
            type: "replace_chunk",
            oldChunk: selectedChunk,
            newChunk,
            description: `Regenerate chunk ${selectedChunk.id} (${config.biome})`,
          }
        : undefined,
    };
  }

  public removeSelectedChunk(map: MapAsset, selectedChunkId: string): ChunkActionResult | null {
    if (map.chunks.length <= 1) {
      return null;
    }
    const chunkToRemove = map.chunks.find((chunk) => chunk.id === selectedChunkId);
    if (!chunkToRemove) {
      return null;
    }

    const next = removeChunk(map, selectedChunkId);
    return {
      map: next,
      selectedChunkId: next.chunks[0]?.id ?? null,
      dirty: true,
      status: `Removed chunk ${selectedChunkId}.`,
      transaction: {
        type: "remove_chunk",
        chunk: chunkToRemove,
        previousBounds: map.bounds,
        newBounds: next.bounds,
        description: `Remove chunk ${selectedChunkId}`,
      },
    };
  }

  private buildAddedChunkMap(
    map: MapAsset,
    targetX: number,
    targetZ: number,
    config: ChunkGenConfig
  ): MapAsset {
    if (config.source === "procedural") {
      return addProceduralChunk(map, targetX, targetZ, {
        biome: config.biome,
        seed: parseProceduralSeed(config.seed),
        waterLevel: map.waterLevel,
        edgeBlendCells: config.edgeBlendCells,
        paintSurfaceMaterials: true,
      });
    }
    return addChunk(map, targetX, targetZ);
  }
}
