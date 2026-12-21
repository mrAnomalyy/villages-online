import {
  CHUNK_RESOLUTION,
  CHUNK_SIZE,
  type MapAsset,
  type TerrainChunkDTO,
  type WaterMask,
} from "@villages/shared";
import { MAP_ASSET_VERSION, MapAssetParser } from "./map-parser";
import { TerrainChunk } from "./terrain-chunk";
import { WorldMap } from "./world-map";

export { MAP_ASSET_VERSION, MapAssetParser };
export { TerrainChunk, type EmptyChunkOptions, type TerrainCellVisit } from "./terrain-chunk";
export { WorldMap } from "./world-map";

export const TEST_MAP_ID = "starter-valley";

const defaultParser = new MapAssetParser();

export function getChunkId(x: number, z: number): string {
  return TerrainChunk.getId(x, z);
}

export function createWaterMask(size: number, fill = false): WaterMask {
  return TerrainChunk.createWaterMask(size, fill);
}

export function createEmptyChunk(
  x: number,
  z: number,
  size: number,
  ...rest: [resolution?: number, height?: number]
): TerrainChunkDTO {
  const [resolution = CHUNK_RESOLUTION, height = 1] = rest;
  return TerrainChunk.createEmpty({ x, z, size, resolution, height }).toDTO();
}

export function getChunkResolution(chunk: TerrainChunkDTO): number {
  return chunk.resolution;
}

export function getChunkSampleStep(chunk: TerrainChunkDTO): number {
  return new TerrainChunk(chunk).getSampleStep();
}

export function getChunkCellSize(chunk: TerrainChunkDTO): number {
  return new TerrainChunk(chunk).getCellSize();
}

export function computeMapBounds(chunks: TerrainChunkDTO[]): MapAsset["bounds"] {
  return WorldMap.computeBounds(chunks);
}

export function parseMapAsset(value: unknown): MapAsset {
  return defaultParser.parse(value);
}

export function cloneMapAsset(map: MapAsset): MapAsset {
  return WorldMap.fromDTO(map).clone().toDTO();
}

export function resolveChunkIdForPosition(x: number, z: number, chunkSize = CHUNK_SIZE): string {
  return getChunkId(Math.floor(x / chunkSize), Math.floor(z / chunkSize));
}

export function getChunkAt(map: MapAsset, chunkX: number, chunkZ: number): TerrainChunkDTO | null {
  return map.chunks.find((chunk) => chunk.x === chunkX && chunk.z === chunkZ) ?? null;
}

export function getChunkById(map: MapAsset, chunkId: string): TerrainChunkDTO | null {
  return map.chunks.find((chunk) => chunk.id === chunkId) ?? null;
}

export function getNeighborChunks(map: MapAsset, centerChunkId: string): TerrainChunkDTO[] {
  return WorldMap.fromDTO(map)
    .getNeighborChunks(centerChunkId)
    .map((chunk) => chunk.toDTO());
}

export function getChunksAroundPosition(map: MapAsset, x: number, z: number): TerrainChunkDTO[] {
  return WorldMap.fromDTO(map)
    .getChunksAroundPosition(x, z)
    .map((chunk) => chunk.toDTO());
}

export function getHeightAt(map: MapAsset, x: number, z: number): number {
  return WorldMap.fromDTO(map).getHeightAt(x, z);
}

export function getWaterAt(map: MapAsset, x: number, z: number): boolean {
  return WorldMap.fromDTO(map).getWaterAt(x, z);
}
