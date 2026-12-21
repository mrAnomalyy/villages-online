import { CHUNK_NEIGHBOR_RADIUS } from "./constants";

export function get3x3ChunkIds(centerChunkId: string): string[] {
  const parts = centerChunkId.split(":");
  if (parts.length !== 2) {
    return [centerChunkId];
  }
  const centerX = Number(parts[0]);
  const centerZ = Number(parts[1]);
  if (Number.isNaN(centerX) || Number.isNaN(centerZ)) {
    return [centerChunkId];
  }

  const chunkIds: string[] = [];
  for (let dz = -CHUNK_NEIGHBOR_RADIUS; dz <= CHUNK_NEIGHBOR_RADIUS; dz += 1) {
    for (let dx = -CHUNK_NEIGHBOR_RADIUS; dx <= CHUNK_NEIGHBOR_RADIUS; dx += 1) {
      chunkIds.push(`${centerX + dx}:${centerZ + dz}`);
    }
  }
  return chunkIds;
}

/**
 * Spatial index mapping entities to chunk buckets for Area-of-Interest queries.
 */
export class SpatialGrid {
  private readonly entityToChunk = new Map<string, string>();
  private readonly chunkToEntities = new Map<string, Set<string>>();

  public get size(): number {
    return this.entityToChunk.size;
  }

  public insert(entityId: string, chunkId: string): void {
    this.setEntityChunk(entityId, chunkId);
  }

  public update(entityId: string, newChunkId: string): void {
    this.setEntityChunk(entityId, newChunkId);
  }

  public remove(entityId: string): void {
    const currentChunk = this.entityToChunk.get(entityId);
    if (!currentChunk) {
      return;
    }

    this.entityToChunk.delete(entityId);
    this.removeFromChunk(entityId, currentChunk);
  }

  public getEntitiesInChunks(chunkIds: string[]): Set<string> {
    const result = new Set<string>();
    for (const chunkId of chunkIds) {
      const entities = this.chunkToEntities.get(chunkId);
      if (!entities) {
        continue;
      }
      for (const entityId of entities) {
        result.add(entityId);
      }
    }
    return result;
  }

  public getChunkForEntity(entityId: string): string | undefined {
    return this.entityToChunk.get(entityId);
  }

  public clear(): void {
    this.entityToChunk.clear();
    this.chunkToEntities.clear();
  }

  private setEntityChunk(entityId: string, chunkId: string): void {
    const currentChunk = this.entityToChunk.get(entityId);
    if (currentChunk === chunkId) {
      return;
    }

    if (currentChunk) {
      this.removeFromChunk(entityId, currentChunk);
    }

    this.entityToChunk.set(entityId, chunkId);
    let chunkSet = this.chunkToEntities.get(chunkId);
    if (!chunkSet) {
      chunkSet = new Set<string>();
      this.chunkToEntities.set(chunkId, chunkSet);
    }
    chunkSet.add(entityId);
  }

  private removeFromChunk(entityId: string, chunkId: string): void {
    const chunkSet = this.chunkToEntities.get(chunkId);
    if (!chunkSet) {
      return;
    }
    chunkSet.delete(entityId);
    if (chunkSet.size === 0) {
      this.chunkToEntities.delete(chunkId);
    }
  }
}
