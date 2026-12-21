import type { MapAsset, MapBounds, MapNpcDefinition } from "@villages/shared";
import { TerrainChunk } from "./terrain-chunk";

export interface ChunkGridSelection {
  bounds?: MapBounds;
  minChunkX?: number;
  maxChunkX?: number;
  minChunkZ?: number;
  maxChunkZ?: number;
  chunkCountX?: number;
  chunkCountZ?: number;
  chunks?: Array<{ x: number; z: number }>;
}

function resolveExplicitChunks(
  chunks: Array<{ x: number; z: number }>
): Array<{ x: number; z: number }> {
  if (chunks.length === 0) {
    throw new Error("options.chunks must contain at least one chunk coordinate.");
  }

  const seenIds = new Set<string>();
  return chunks.map(({ x, z }) => {
    const id = TerrainChunk.getId(x, z);
    if (seenIds.has(id)) {
      throw new Error(`Duplicate chunk coordinate in options.chunks: ${id}.`);
    }
    seenIds.add(id);
    return { x, z };
  });
}

function resolveChunkBounds(options: ChunkGridSelection): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  if (options.bounds) {
    const { minChunkX, maxChunkX, minChunkZ, maxChunkZ } = options.bounds;
    return { minX: minChunkX, maxX: maxChunkX, minZ: minChunkZ, maxZ: maxChunkZ };
  }

  if (options.chunkCountX !== undefined || options.chunkCountZ !== undefined) {
    const countX = options.chunkCountX ?? 1;
    const countZ = options.chunkCountZ ?? countX;
    return { minX: 0, maxX: countX - 1, minZ: 0, maxZ: countZ - 1 };
  }

  const minX = options.minChunkX ?? 0;
  const minZ = options.minChunkZ ?? 0;
  return { minX, maxX: options.maxChunkX ?? minX, minZ, maxZ: options.maxChunkZ ?? minZ };
}

function cloneNpcDefinition(npc: MapNpcDefinition): MapNpcDefinition {
  if (npc.behavior.type === "patrol") {
    return {
      ...npc,
      position: { ...npc.position },
      behavior: {
        type: "patrol",
        points: npc.behavior.points.map((point) => ({ ...point })),
      },
    };
  }

  if (npc.behavior.type === "wandering") {
    return {
      ...npc,
      position: { ...npc.position },
      behavior: { type: "wandering", radius: npc.behavior.radius },
    };
  }

  return {
    ...npc,
    position: { ...npc.position },
    behavior: { type: "standing" },
  };
}

/**
 * Domain model of a multi-chunk world map with O(1) chunk indexing and spatial queries.
 */
export class WorldMap {
  public readonly version: 1;
  public readonly mapId: string;
  public readonly name: string;
  public readonly chunkSize: number;
  public readonly chunkResolution: number;
  public readonly waterLevel: number;
  public bounds: MapBounds;
  public npcs: MapNpcDefinition[];

  private readonly chunkMap: Map<string, TerrainChunk>;

  constructor(asset: MapAsset) {
    this.version = asset.version;
    this.mapId = asset.mapId;
    this.name = asset.name;
    this.chunkSize = asset.chunkSize;
    this.chunkResolution = asset.chunkResolution;
    this.waterLevel = asset.waterLevel;
    this.bounds = { ...asset.bounds };
    this.npcs = asset.npcs;
    this.chunkMap = new Map(asset.chunks.map((chunk) => [chunk.id, new TerrainChunk(chunk)]));
  }

  public static fromDTO(asset: MapAsset): WorldMap {
    return new WorldMap(asset);
  }

  public static computeBounds(chunks: ReadonlyArray<{ x: number; z: number }>): MapBounds {
    const xs = chunks.map((chunk) => chunk.x);
    const zs = chunks.map((chunk) => chunk.z);

    return {
      minChunkX: Math.min(...xs),
      maxChunkX: Math.max(...xs),
      minChunkZ: Math.min(...zs),
      maxChunkZ: Math.max(...zs),
    };
  }

  public static resolveChunkCoordinates(
    options: ChunkGridSelection
  ): Array<{ x: number; z: number }> {
    for (const [label, value] of [
      ["chunkCountX", options.chunkCountX],
      ["chunkCountZ", options.chunkCountZ],
    ] as const) {
      if (value !== undefined && (!Number.isInteger(value) || value <= 0)) {
        throw new Error(`${label} must be a positive integer, received ${value}.`);
      }
    }

    if (options.chunks !== undefined) {
      return resolveExplicitChunks(options.chunks);
    }

    const { minX, maxX, minZ, maxZ } = resolveChunkBounds(options);
    if (minX > maxX) {
      throw new Error(
        `Invalid chunk X range: minChunkX (${minX}) cannot exceed maxChunkX (${maxX}).`
      );
    }
    if (minZ > maxZ) {
      throw new Error(
        `Invalid chunk Z range: minChunkZ (${minZ}) cannot exceed maxChunkZ (${maxZ}).`
      );
    }

    const coords: Array<{ x: number; z: number }> = [];
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        coords.push({ x, z });
      }
    }
    return coords;
  }

  public getChunk(id: string): TerrainChunk | undefined;
  public getChunk(chunkX: number, chunkZ: number): TerrainChunk | undefined;
  public getChunk(idOrX: string | number, chunkZ?: number): TerrainChunk | undefined {
    if (typeof idOrX === "string") {
      return this.chunkMap.get(idOrX);
    }

    return this.chunkMap.get(TerrainChunk.getId(idOrX, chunkZ ?? 0));
  }

  public getChunks(): TerrainChunk[] {
    return Array.from(this.chunkMap.values());
  }

  public getHeightAt(x: number, z: number): number {
    const chunkX = Math.floor(x / this.chunkSize);
    const chunkZ = Math.floor(z / this.chunkSize);
    const chunk = this.getChunk(chunkX, chunkZ);
    if (!chunk) {
      return 0;
    }

    return chunk.getHeightAtLocal(x - chunk.x * this.chunkSize, z - chunk.z * this.chunkSize);
  }

  public getWaterAt(x: number, z: number): boolean {
    const chunkX = Math.floor(x / this.chunkSize);
    const chunkZ = Math.floor(z / this.chunkSize);
    const chunk = this.getChunk(chunkX, chunkZ);
    if (!chunk) {
      return false;
    }

    return chunk.getWaterAtLocal(x - chunk.x * this.chunkSize, z - chunk.z * this.chunkSize);
  }

  public addChunk(chunk: TerrainChunk): boolean {
    if (this.chunkMap.has(chunk.id)) {
      return false;
    }

    this.chunkMap.set(chunk.id, chunk);
    this.recalculateBounds();
    return true;
  }

  public removeChunk(id: string): boolean {
    if (this.chunkMap.size <= 1 || !this.chunkMap.has(id)) {
      return false;
    }

    this.chunkMap.delete(id);
    this.recalculateBounds();
    return true;
  }

  public getNeighborChunks(centerChunkId: string): TerrainChunk[] {
    const [chunkX, chunkZ] = centerChunkId.split(":").map(Number);
    const chunks: TerrainChunk[] = [];

    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nextChunk = this.getChunk(chunkX + dx, chunkZ + dz);
        if (nextChunk) {
          chunks.push(nextChunk);
        }
      }
    }

    return chunks;
  }

  public getChunksAroundPosition(x: number, z: number): TerrainChunk[] {
    const chunkId = TerrainChunk.getId(
      Math.floor(x / this.chunkSize),
      Math.floor(z / this.chunkSize)
    );
    return this.getNeighborChunks(chunkId);
  }

  public recalculateBounds(): MapBounds {
    this.bounds = WorldMap.computeBounds(this.getChunks());
    return this.bounds;
  }

  public clone(): WorldMap {
    return new WorldMap({
      version: this.version,
      mapId: this.mapId,
      name: this.name,
      chunkSize: this.chunkSize,
      chunkResolution: this.chunkResolution,
      waterLevel: this.waterLevel,
      bounds: { ...this.bounds },
      chunks: this.getChunks().map((chunk) => chunk.clone().toDTO()),
      npcs: this.npcs.map(cloneNpcDefinition),
    });
  }

  public toDTO(): MapAsset {
    return {
      version: this.version,
      mapId: this.mapId,
      name: this.name,
      chunkSize: this.chunkSize,
      chunkResolution: this.chunkResolution,
      waterLevel: this.waterLevel,
      bounds: { ...this.bounds },
      chunks: this.getChunks().map((chunk) => chunk.toDTO()),
      npcs: this.npcs.map(cloneNpcDefinition),
    };
  }
}
