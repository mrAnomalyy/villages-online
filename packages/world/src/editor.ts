import type { MapAsset, MapNpcDefinition, TerrainChunkDTO, Vector3Like } from "@villages/shared";
import {
  DEFAULT_PROCEDURAL_OPTIONS,
  generateProceduralChunk,
  type ProceduralGenOptions,
} from "./generator";
import { cloneMapAsset, computeMapBounds, createEmptyChunk, getChunkId } from "./map";
import { ProceduralBrush, type ProceduralBrushTarget } from "./brushes/procedural-brush";
import { SculptBrush, type SculptBrushOptions } from "./brushes/sculpt-brush";
import { SurfaceBrush, type SurfaceBrushOptions } from "./brushes/surface-brush";
import { WaterBrush, type WaterBrushOptions } from "./brushes/water-brush";
import { ChunkEdgeBlender } from "./chunk-blender";
import { NpcCatalog, type NpcDefinitionPatch } from "./npc-catalog";

export { BaseTerrainBrush } from "./brushes/base-terrain-brush";
export type {
  BrushCellContext,
  BrushGridMode,
  WorldBrushTarget,
} from "./brushes/base-terrain-brush";
export { ProceduralBrush } from "./brushes/procedural-brush";
export type { ProceduralBrushBlendMode, ProceduralBrushTarget } from "./brushes/procedural-brush";
export { SculptBrush } from "./brushes/sculpt-brush";
export type { SculptBrushOptions } from "./brushes/sculpt-brush";
export { SurfaceBrush } from "./brushes/surface-brush";
export type { SurfaceBrushOptions } from "./brushes/surface-brush";
export { WaterBrush } from "./brushes/water-brush";
export type { WaterBrushOptions } from "./brushes/water-brush";
export { ChunkEdgeBlender } from "./chunk-blender";
export type { ChunkBlendOptions, ChunkEdgeDirection } from "./chunk-blender";
export { NpcCatalog } from "./npc-catalog";
export type { NpcDefinitionPatch } from "./npc-catalog";

export type ProceduralChunkEditOptions = ProceduralGenOptions & {
  edgeBlendCells?: number;
};

const DEFAULT_EDGE_BLEND_CELLS = 8;

const sculptBrush = new SculptBrush();
const waterBrush = new WaterBrush();
const surfaceBrush = new SurfaceBrush();
const proceduralBrush = new ProceduralBrush();
const chunkBlender = new ChunkEdgeBlender();
const npcCatalog = new NpcCatalog();

function buildAndBlendProceduralChunk(
  map: MapAsset,
  coords: { x: number; z: number },
  options: ProceduralChunkEditOptions,
  excludedChunkId?: string
): TerrainChunkDTO {
  const size = options.size ?? map.chunkSize;
  const resolution = options.resolution ?? map.chunkResolution;
  const waterLevel = options.waterLevel ?? map.waterLevel;
  const paintSurfaceMaterials =
    options.paintSurfaceMaterials ?? DEFAULT_PROCEDURAL_OPTIONS.paintSurfaceMaterials;
  const edgeBlendCells = options.edgeBlendCells ?? DEFAULT_EDGE_BLEND_CELLS;

  const generated = generateProceduralChunk(coords.x, coords.z, {
    ...options,
    size,
    resolution,
    waterLevel,
    paintSurfaceMaterials,
  });

  const neighbors = excludedChunkId
    ? map.chunks.filter((c) => c.id !== excludedChunkId)
    : map.chunks;

  return chunkBlender.blend(generated, neighbors, {
    edgeBlendCells,
    waterLevel,
    paintSurfaceMaterials,
  });
}

export function addChunk(map: MapAsset, x: number, z: number): MapAsset {
  if (map.chunks.some((chunk) => chunk.x === x && chunk.z === z)) {
    return cloneMapAsset(map);
  }

  const next = cloneMapAsset(map);
  next.chunks.push(createEmptyChunk(x, z, map.chunkSize, map.chunkResolution));
  next.chunks.sort((left, right) => left.z - right.z || left.x - right.x);
  next.bounds = computeMapBounds(next.chunks);
  return next;
}

/**
 * Generates and adds a new procedural chunk at `(x, z)`, smoothly blending its borders
 * into any existing direct neighbors in `map.chunks`. Throws if `${x}:${z}` already exists.
 */
export function addProceduralChunk(
  map: MapAsset,
  x: number,
  z: number,
  options: ProceduralChunkEditOptions = {}
): MapAsset {
  const chunkId = getChunkId(x, z);
  if (map.chunks.some((chunk) => chunk.id === chunkId || (chunk.x === x && chunk.z === z))) {
    throw new Error(`Chunk ${chunkId} already exists in map.`);
  }

  const next = cloneMapAsset(map);
  const newChunk = buildAndBlendProceduralChunk(next, { x, z }, options);
  next.chunks.push(newChunk);
  next.chunks.sort((left, right) => left.z - right.z || left.x - right.x);
  next.bounds = computeMapBounds(next.chunks);
  return next;
}

/**
 * Regenerates an existing chunk identified by `chunkId` with procedural terrain, smoothly
 * blending its borders into surrounding neighbor chunks (excluding itself).
 */
export function regenerateProceduralChunk(
  map: MapAsset,
  chunkId: string,
  options: ProceduralChunkEditOptions = {}
): MapAsset {
  const targetIndex = map.chunks.findIndex((chunk) => chunk.id === chunkId);
  if (targetIndex < 0) {
    throw new Error(`Chunk ${chunkId} not found in map.`);
  }

  const next = cloneMapAsset(map);
  const existing = next.chunks[targetIndex];
  const regenerated = buildAndBlendProceduralChunk(
    next,
    { x: existing.x, z: existing.z },
    {
      ...options,
      size: options.size ?? existing.size,
      resolution: options.resolution ?? existing.resolution,
    },
    chunkId
  );

  next.chunks[targetIndex] = regenerated;
  next.bounds = computeMapBounds(next.chunks);
  return next;
}

export function removeChunk(map: MapAsset, chunkId: string): MapAsset {
  if (map.chunks.length === 1) {
    return cloneMapAsset(map);
  }

  const next = cloneMapAsset(map);
  next.chunks = next.chunks.filter((chunk) => chunk.id !== chunkId);
  next.bounds = computeMapBounds(next.chunks);
  return next;
}

export function sculptTerrain(map: MapAsset, target: SculptBrushOptions): MapAsset {
  return sculptBrush.apply(map, target);
}

export function paintWater(map: MapAsset, target: WaterBrushOptions): MapAsset {
  return waterBrush.apply(map, target);
}

/**
 * Paints a discrete `SurfaceMaterialId` onto terrain cells within `target.radius`.
 */
export function paintSurface(map: MapAsset, target: SurfaceBrushOptions): MapAsset {
  return surfaceBrush.apply(map, target);
}

/**
 * Stamps or sculpts procedural biome elevation across chunk boundaries within `target.radius`,
 * optionally updating submerged water cells and auto-classified surface materials.
 */
export function applyProceduralBrush(map: MapAsset, target: ProceduralBrushTarget): MapAsset {
  return proceduralBrush.apply(map, target);
}

export function createNpcDefinition(
  map: MapAsset,
  input?: Partial<MapNpcDefinition>
): { map: MapAsset; npc: MapNpcDefinition } {
  return npcCatalog.create(map, input);
}

export function updateNpcDefinition(
  map: MapAsset,
  npcId: string,
  patch: NpcDefinitionPatch
): MapAsset {
  return npcCatalog.update(map, npcId, patch);
}

export function deleteNpcDefinition(map: MapAsset, npcId: string): MapAsset {
  return npcCatalog.delete(map, npcId);
}

export function appendPatrolPoint(map: MapAsset, npcId: string, point: Vector3Like): MapAsset {
  return npcCatalog.appendPatrolPoint(map, npcId, point);
}

export function removePatrolPoint(map: MapAsset, npcId: string, index: number): MapAsset {
  return npcCatalog.removePatrolPoint(map, npcId, index);
}
