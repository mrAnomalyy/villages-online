import type {
  MapAsset,
  MapNpcDefinition,
  NpcBehavior,
  TerrainChunkDTO,
  Vector3Like,
} from "@villages/shared";
import { SURFACE_MATERIAL_GRASS } from "@villages/shared";
import {
  BIOME_PRESETS,
  DEFAULT_PROCEDURAL_OPTIONS,
  ProceduralWorldGenerator,
  classifySurfaceMaterial,
  computeCellSlope,
  generateChunkSurface,
  generateProceduralChunk,
  smoothstep,
  type BiomeType,
  type ProceduralGenOptions,
} from "./generator";
import {
  cloneMapAsset,
  computeMapBounds,
  createEmptyChunk,
  getChunkCellSize,
  getChunkId,
  getChunkResolution,
  getChunkSampleStep,
} from "./map";

export type WorldBrushTarget = {
  worldX: number;
  worldZ: number;
  radius: number;
};

export type ProceduralChunkEditOptions = ProceduralGenOptions & {
  edgeBlendCells?: number;
};

export type ProceduralBrushBlendMode = "add" | "carve" | "blend" | "max";

export type ProceduralBrushTarget = WorldBrushTarget & {
  biome: BiomeType;
  seed: number | string;
  blendMode: ProceduralBrushBlendMode;
  strength: number;
  worldSpace?: boolean;
  updateWater?: boolean;
  paintSurface?: boolean;
};

function clampIndex(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

function brushIntersectsChunk(
  worldX: number,
  worldZ: number,
  radius: number,
  map: MapAsset,
  chunk: MapAsset["chunks"][number]
): boolean {
  const minX = chunk.x * map.chunkSize;
  const minZ = chunk.z * map.chunkSize;
  const maxX = minX + chunk.size;
  const maxZ = minZ + chunk.size;
  const nearestX = Math.max(minX, Math.min(maxX, worldX));
  const nearestZ = Math.max(minZ, Math.min(maxZ, worldZ));
  return Math.hypot(nearestX - worldX, nearestZ - worldZ) <= radius;
}

type ChunkCellSample = {
  worldX: number;
  worldZ: number;
  distance: number;
};

function mapChunkCells(
  map: MapAsset,
  target: WorldBrushTarget,
  update: (value: number | boolean, sample: ChunkCellSample) => number | boolean,
  key: "heights" | "water" | "surface"
): MapAsset {
  const next = cloneMapAsset(map);
  for (const chunk of next.chunks) {
    if (!brushIntersectsChunk(target.worldX, target.worldZ, target.radius, next, chunk)) {
      continue;
    }

    const resolution = getChunkResolution(chunk);
    const cellSize = getChunkCellSize(chunk);
    const chunkOriginX = chunk.x * next.chunkSize;
    const chunkOriginZ = chunk.z * next.chunkSize;
    const minColumn = clampIndex(
      Math.floor((target.worldX - target.radius - chunkOriginX) / cellSize),
      resolution - 1
    );
    const maxColumn = clampIndex(
      Math.ceil((target.worldX + target.radius - chunkOriginX) / cellSize),
      resolution - 1
    );
    const minRow = clampIndex(
      Math.floor((target.worldZ - target.radius - chunkOriginZ) / cellSize),
      resolution - 1
    );
    const maxRow = clampIndex(
      Math.ceil((target.worldZ + target.radius - chunkOriginZ) / cellSize),
      resolution - 1
    );

    if (key === "surface" && !chunk.surface) {
      chunk.surface = Array.from({ length: resolution }, () =>
        Array.from({ length: resolution }, () => SURFACE_MATERIAL_GRASS)
      );
    }

    for (let row = minRow; row <= maxRow; row += 1) {
      for (let column = minColumn; column <= maxColumn; column += 1) {
        const sampleWorldX = chunkOriginX + (column + 0.5) * cellSize;
        const sampleWorldZ = chunkOriginZ + (row + 0.5) * cellSize;
        const distance = Math.hypot(sampleWorldX - target.worldX, sampleWorldZ - target.worldZ);
        if (distance > target.radius) {
          continue;
        }
        const sample: ChunkCellSample = {
          worldX: sampleWorldX,
          worldZ: sampleWorldZ,
          distance,
        };
        if (key === "heights") {
          chunk.heights[row][column] = update(chunk.heights[row][column], sample) as number;
        } else if (key === "water") {
          chunk.water[row][column] = update(chunk.water[row][column], sample) as boolean;
        } else if (key === "surface") {
          chunk.surface![row][column] = update(chunk.surface![row][column], sample) as number;
        }
      }
    }
  }

  next.bounds = computeMapBounds(next.chunks);
  return next;
}

function sculptChunkTerrain(
  chunk: MapAsset["chunks"][number],
  map: MapAsset,
  target: WorldBrushTarget & { delta: number; intensity: number }
): void {
  const radius = Math.max(0.8, target.radius + 0.6);
  const nextHeights = chunk.heights.map((row) => [...row]);
  const sampleStep = getChunkSampleStep(chunk);
  const chunkOriginX = chunk.x * map.chunkSize;
  const chunkOriginZ = chunk.z * map.chunkSize;
  const resolution = getChunkResolution(chunk);
  const minColumn = clampIndex(
    Math.floor((target.worldX - radius - chunkOriginX) / sampleStep),
    resolution - 1
  );
  const maxColumn = clampIndex(
    Math.ceil((target.worldX + radius - chunkOriginX) / sampleStep),
    resolution - 1
  );
  const minRow = clampIndex(
    Math.floor((target.worldZ - radius - chunkOriginZ) / sampleStep),
    resolution - 1
  );
  const maxRow = clampIndex(
    Math.ceil((target.worldZ + radius - chunkOriginZ) / sampleStep),
    resolution - 1
  );

  for (let row = minRow; row <= maxRow; row += 1) {
    for (let column = minColumn; column <= maxColumn; column += 1) {
      const sampleX = chunkOriginX + column * sampleStep;
      const sampleZ = chunkOriginZ + row * sampleStep;
      const distance = Math.hypot(sampleX - target.worldX, sampleZ - target.worldZ);
      if (distance > radius) {
        continue;
      }

      const normalized = distance / radius;
      const falloff = Math.cos((normalized * Math.PI) / 2) ** 2;
      const amount = target.delta * target.intensity * falloff;
      nextHeights[row][column] = Math.max(
        0,
        Number((nextHeights[row][column] + amount).toFixed(2))
      );
    }
  }

  chunk.heights = nextHeights;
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

function sampleNeighborEdgeHeight(
  neighbor: TerrainChunkDTO,
  edge: "west" | "east" | "south" | "north",
  index: number,
  targetResolution: number
): number {
  const neighborRes = getChunkResolution(neighbor);
  const t = targetResolution > 1 ? index / (targetResolution - 1) : 0;
  const samplePos = t * (neighborRes - 1);
  const lo = Math.floor(samplePos);
  const hi = Math.min(neighborRes - 1, lo + 1);
  const frac = samplePos - lo;

  const readAt = (pos: number): number => {
    switch (edge) {
      case "west":
        return neighbor.heights[pos][neighborRes - 1];
      case "east":
        return neighbor.heights[pos][0];
      case "south":
        return neighbor.heights[neighborRes - 1][pos];
      case "north":
        return neighbor.heights[0][pos];
    }
  };

  const vLo = readAt(lo);
  if (lo === hi || frac === 0) {
    return vLo;
  }
  return vLo + (readAt(hi) - vLo) * frac;
}

function blendChunkWithNeighbors(
  chunk: TerrainChunkDTO,
  neighbors: TerrainChunkDTO[],
  edgeBlendCells: number,
  waterLevel: number,
  paintSurfaceMaterials: boolean
): TerrainChunkDTO {
  if (edgeBlendCells <= 0) {
    return chunk;
  }

  const west = neighbors.find((c) => c.x === chunk.x - 1 && c.z === chunk.z);
  const east = neighbors.find((c) => c.x === chunk.x + 1 && c.z === chunk.z);
  const south = neighbors.find((c) => c.x === chunk.x && c.z === chunk.z - 1);
  const north = neighbors.find((c) => c.x === chunk.x && c.z === chunk.z + 1);

  if (!west && !east && !south && !north) {
    return chunk;
  }

  const resolution = getChunkResolution(chunk);
  const blendedHeights = chunk.heights.map((row) => [...row]);

  for (let row = 0; row < resolution; row += 1) {
    for (let col = 0; col < resolution; col += 1) {
      const influences: Array<{ dist: number; alpha: number; targetHeight: number }> = [];

      if (west && col < edgeBlendCells) {
        influences.push({
          dist: col,
          alpha: 1 - smoothstep(0, 1, col / edgeBlendCells),
          targetHeight: sampleNeighborEdgeHeight(west, "west", row, resolution),
        });
      }
      if (east && resolution - 1 - col < edgeBlendCells) {
        const dist = resolution - 1 - col;
        influences.push({
          dist,
          alpha: 1 - smoothstep(0, 1, dist / edgeBlendCells),
          targetHeight: sampleNeighborEdgeHeight(east, "east", row, resolution),
        });
      }
      if (south && row < edgeBlendCells) {
        influences.push({
          dist: row,
          alpha: 1 - smoothstep(0, 1, row / edgeBlendCells),
          targetHeight: sampleNeighborEdgeHeight(south, "south", col, resolution),
        });
      }
      if (north && resolution - 1 - row < edgeBlendCells) {
        const dist = resolution - 1 - row;
        influences.push({
          dist,
          alpha: 1 - smoothstep(0, 1, dist / edgeBlendCells),
          targetHeight: sampleNeighborEdgeHeight(north, "north", col, resolution),
        });
      }

      if (influences.length === 0) {
        continue;
      }

      // Exact border cells (dist === 0) lock directly to adjacent neighbor edges so shared
      // seams match within floating-point precision; interior cells weight by alpha / dist.
      const borderInfluences = influences.filter((inf) => inf.dist === 0);
      if (borderInfluences.length > 0) {
        const avg =
          borderInfluences.reduce((sum, inf) => sum + inf.targetHeight, 0) /
          borderInfluences.length;
        blendedHeights[row][col] = avg;
        continue;
      }

      let maxAlpha = 0;
      let weightedSum = 0;
      let weightTotal = 0;
      for (const inf of influences) {
        if (inf.alpha > maxAlpha) {
          maxAlpha = inf.alpha;
        }
        const weight = inf.alpha / inf.dist;
        weightedSum += weight * inf.targetHeight;
        weightTotal += weight;
      }

      if (weightTotal > 0 && maxAlpha > 0) {
        const neighborTarget = weightedSum / weightTotal;
        const baseHeight = chunk.heights[row][col];
        blendedHeights[row][col] = baseHeight + (neighborTarget - baseHeight) * maxAlpha;
      }
    }
  }

  const water = chunk.water.map((row, rowIndex) =>
    row.map((_, colIndex) => blendedHeights[rowIndex][colIndex] <= waterLevel)
  );

  const result: TerrainChunkDTO = {
    ...chunk,
    heights: blendedHeights,
    water,
  };

  if (paintSurfaceMaterials) {
    result.surface = generateChunkSurface(blendedHeights, chunk.size, waterLevel);
  }

  return result;
}

function buildAndBlendProceduralChunk(
  map: MapAsset,
  x: number,
  z: number,
  options: ProceduralChunkEditOptions,
  excludedChunkId?: string
): TerrainChunkDTO {
  const size = options.size ?? map.chunkSize;
  const resolution = options.resolution ?? map.chunkResolution;
  const waterLevel = options.waterLevel ?? map.waterLevel;
  const paintSurfaceMaterials =
    options.paintSurfaceMaterials ?? DEFAULT_PROCEDURAL_OPTIONS.paintSurfaceMaterials;
  const edgeBlendCells = options.edgeBlendCells ?? 8;

  const generated = generateProceduralChunk(x, z, {
    ...options,
    size,
    resolution,
    waterLevel,
    paintSurfaceMaterials,
  });

  const neighbors = excludedChunkId
    ? map.chunks.filter((c) => c.id !== excludedChunkId)
    : map.chunks;

  return blendChunkWithNeighbors(
    generated,
    neighbors,
    edgeBlendCells,
    waterLevel,
    paintSurfaceMaterials
  );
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
  const newChunk = buildAndBlendProceduralChunk(next, x, z, options);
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
    existing.x,
    existing.z,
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

function computeBrushFalloff(distance: number, radius: number): number {
  if (radius <= 0) {
    return distance === 0 ? 1 : 0;
  }
  if (distance >= radius) {
    return 0;
  }
  return 1 - smoothstep(0, 1, distance / radius);
}

function computeProceduralBrushHeight(
  currentHeight: number,
  generatedHeight: number,
  biomeBase: number,
  blendMode: ProceduralBrushBlendMode,
  influence: number
): number {
  const clampedMix = Math.max(0, Math.min(1, influence));
  switch (blendMode) {
    case "add":
      return currentHeight + Math.max(0, generatedHeight - biomeBase) * influence;
    case "carve":
      return currentHeight - Math.max(0, generatedHeight - biomeBase) * influence;
    case "blend":
      return currentHeight + (generatedHeight - currentHeight) * clampedMix;
    case "max":
      return Math.max(
        currentHeight,
        currentHeight + (generatedHeight - currentHeight) * clampedMix
      );
  }
}

/**
 * Stamps or sculpts procedural biome elevation across chunk boundaries within `target.radius`,
 * optionally updating submerged water cells and auto-classified surface materials.
 */
export function applyProceduralBrush(map: MapAsset, target: ProceduralBrushTarget): MapAsset {
  const next = cloneMapAsset(map);
  const strength = Math.max(0, target.strength);
  if (strength === 0) {
    return next;
  }

  const generator = new ProceduralWorldGenerator({
    biome: target.biome,
    seed: target.seed,
    waterLevel: next.waterLevel,
  });
  const biomeBase =
    BIOME_PRESETS[target.biome]?.baseHeight ?? DEFAULT_PROCEDURAL_OPTIONS.baseHeight;

  for (const chunk of next.chunks) {
    if (!brushIntersectsChunk(target.worldX, target.worldZ, target.radius, next, chunk)) {
      continue;
    }

    const resolution = getChunkResolution(chunk);
    const sampleStep = getChunkSampleStep(chunk);
    const chunkOriginX = chunk.x * next.chunkSize;
    const chunkOriginZ = chunk.z * next.chunkSize;

    const minColumn =
      sampleStep > 0
        ? clampIndex(
            Math.floor((target.worldX - target.radius - chunkOriginX) / sampleStep),
            resolution - 1
          )
        : 0;
    const maxColumn =
      sampleStep > 0
        ? clampIndex(
            Math.ceil((target.worldX + target.radius - chunkOriginX) / sampleStep),
            resolution - 1
          )
        : 0;
    const minRow =
      sampleStep > 0
        ? clampIndex(
            Math.floor((target.worldZ - target.radius - chunkOriginZ) / sampleStep),
            resolution - 1
          )
        : 0;
    const maxRow =
      sampleStep > 0
        ? clampIndex(
            Math.ceil((target.worldZ + target.radius - chunkOriginZ) / sampleStep),
            resolution - 1
          )
        : 0;

    const modifiedCells: Array<{ row: number; column: number }> = [];

    for (let row = minRow; row <= maxRow; row += 1) {
      const localZ = row === resolution - 1 ? chunk.size : row === 0 ? 0 : row * sampleStep;
      const worldZ = chunkOriginZ + localZ;

      for (let column = minColumn; column <= maxColumn; column += 1) {
        const localX =
          column === resolution - 1 ? chunk.size : column === 0 ? 0 : column * sampleStep;
        const worldX = chunkOriginX + localX;

        const distance = Math.hypot(worldX - target.worldX, worldZ - target.worldZ);
        if (distance > target.radius) {
          continue;
        }

        const falloff = computeBrushFalloff(distance, target.radius);
        if (falloff <= 0) {
          continue;
        }

        const sampleX = target.worldSpace ? worldX : worldX - target.worldX;
        const sampleZ = target.worldSpace ? worldZ : worldZ - target.worldZ;
        const generatedHeight = generator.computeHeight(sampleX, sampleZ, chunk.x, chunk.z).height;

        chunk.heights[row][column] = computeProceduralBrushHeight(
          chunk.heights[row][column],
          generatedHeight,
          biomeBase,
          target.blendMode,
          falloff * strength
        );
        modifiedCells.push({ row, column });
      }
    }

    if (modifiedCells.length === 0) {
      continue;
    }

    if (target.updateWater) {
      for (const { row, column } of modifiedCells) {
        chunk.water[row][column] = chunk.heights[row][column] <= next.waterLevel;
      }
    }

    if (target.paintSurface) {
      if (!chunk.surface) {
        chunk.surface = Array.from({ length: resolution }, () =>
          Array.from({ length: resolution }, () => SURFACE_MATERIAL_GRASS)
        );
      }
      for (const { row, column } of modifiedCells) {
        const slope = computeCellSlope(chunk.heights, row, column, sampleStep);
        chunk.surface[row][column] = classifySurfaceMaterial(
          chunk.heights[row][column],
          slope,
          next.waterLevel
        );
      }
    }
  }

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

export function sculptTerrain(
  map: MapAsset,
  target: WorldBrushTarget & { delta: number; intensity: number }
): MapAsset {
  const next = cloneMapAsset(map);
  for (const chunk of next.chunks) {
    if (brushIntersectsChunk(target.worldX, target.worldZ, target.radius + 0.6, next, chunk)) {
      sculptChunkTerrain(chunk, next, target);
    }
  }

  next.bounds = computeMapBounds(next.chunks);
  return next;
}

export function paintWater(map: MapAsset, target: WorldBrushTarget & { value: boolean }): MapAsset {
  return mapChunkCells(map, target, () => target.value, "water");
}

/**
 * Computes the per-cell application probability for surface painting.
 *
 * Each terrain cell stores a single discrete integer `SurfaceMaterialId` rather than continuous
 * multi-layer blend weights, so `opacity` and `hardness` cannot alpha-blend materials directly.
 * Instead, they drive probabilistic stippling: cells within the inner core
 * (`normalizedDistance <= hardness`) receive full `opacity`, while cells in the outer rim
 * linearly fall off to 0 at the brush boundary.
 */
function computeSurfaceBrushProbability(
  distance: number,
  radius: number,
  opacity: number,
  hardness: number
): number {
  const normalizedDistance = radius > 0 ? distance / radius : 0;
  let falloff = 1;
  if (normalizedDistance > hardness) {
    // Clamp divisor away from 0 when hardness approaches 1 to avoid NaN/Infinity.
    falloff = Math.max(0, (1 - normalizedDistance) / Math.max(0.01, 1 - hardness));
  }
  return falloff * opacity;
}

function shouldApplyStochasticPaint(
  distance: number,
  radius: number,
  opacity: number,
  hardness: number
): boolean {
  if (opacity >= 1 && hardness >= 1) {
    return true;
  }
  const probability = computeSurfaceBrushProbability(distance, radius, opacity, hardness);
  return probability >= 1 || Math.random() < probability;
}

/**
 * Paints a discrete `SurfaceMaterialId` onto terrain cells within `target.radius`.
 *
 * When `opacity < 1` or `hardness < 1`, applies probabilistic stippling so soft edges and
 * partial opacity blend naturally across discrete integer surface cells.
 */
export function paintSurface(
  map: MapAsset,
  target: WorldBrushTarget & { materialId: number; opacity?: number; hardness?: number }
): MapAsset {
  const opacity = target.opacity ?? 1;
  const hardness = target.hardness ?? 1;

  return mapChunkCells(
    map,
    target,
    (currentValue, sample) =>
      shouldApplyStochasticPaint(sample.distance, target.radius, opacity, hardness)
        ? target.materialId
        : currentValue,
    "surface"
  );
}

export function createNpcDefinition(
  map: MapAsset,
  input?: Partial<MapNpcDefinition>
): { map: MapAsset; npc: MapNpcDefinition } {
  const next = cloneMapAsset(map);
  const npc: MapNpcDefinition = {
    id: input?.id ?? `npc-${next.npcs.length + 1}`,
    label: input?.label ?? `NPC ${next.npcs.length + 1}`,
    position: input?.position ?? { x: 8, y: 1, z: 8 },
    behavior: input?.behavior ?? { type: "standing" },
  };
  next.npcs.push(npc);
  return { map: next, npc };
}

export function updateNpcDefinition(
  map: MapAsset,
  npcId: string,
  patch: Partial<Omit<MapNpcDefinition, "behavior">> & { behavior?: NpcBehavior }
): MapAsset {
  const next = cloneMapAsset(map);
  next.npcs = next.npcs.map((npc) =>
    npc.id === npcId
      ? {
          ...npc,
          ...patch,
          position: patch.position ?? npc.position,
          behavior: patch.behavior ?? npc.behavior,
        }
      : npc
  );
  return next;
}

export function deleteNpcDefinition(map: MapAsset, npcId: string): MapAsset {
  const next = cloneMapAsset(map);
  next.npcs = next.npcs.filter((npc) => npc.id !== npcId);
  return next;
}

export function appendPatrolPoint(map: MapAsset, npcId: string, point: Vector3Like): MapAsset {
  const next = cloneMapAsset(map);
  next.npcs = next.npcs.map((npc) => {
    if (npc.id !== npcId) {
      return npc;
    }

    if (npc.behavior.type !== "patrol") {
      return {
        ...npc,
        behavior: {
          type: "patrol",
          points: [{ ...npc.position }, point],
        },
      };
    }

    return {
      ...npc,
      behavior: {
        type: "patrol",
        points: [...npc.behavior.points, point],
      },
    };
  });
  return next;
}

export function removePatrolPoint(map: MapAsset, npcId: string, index: number): MapAsset {
  const next = cloneMapAsset(map);
  next.npcs = next.npcs.map((npc) => {
    if (npc.id !== npcId || npc.behavior.type !== "patrol") {
      return npc;
    }

    const points = npc.behavior.points.filter((_, pointIndex) => pointIndex !== index);
    return {
      ...npc,
      behavior: points.length >= 2 ? { type: "patrol", points } : { type: "standing" },
    };
  });
  return next;
}
