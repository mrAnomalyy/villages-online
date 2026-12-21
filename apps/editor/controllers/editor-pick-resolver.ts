import type { Scene } from "@babylonjs/core";
import type { MapAsset } from "@villages/shared";
import { getChunkAt, getChunkResolution, getHeightAt } from "@villages/world";
import type { TerrainPick } from "../tools/editor-tool";

export type PickMetadata =
  | { kind: "chunk"; chunkId: string }
  | { kind: "npc"; npcId: string }
  | undefined;

const EDGE_EPSILON = 1e-4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function resolveTerrainPickFromScene(
  scene: Scene,
  map: MapAsset,
  pointer: { x: number; y: number }
): TerrainPick | null {
  const pick = scene.pick(pointer.x, pointer.y);
  const metadata = pick?.hit ? (pick.pickedMesh?.metadata as PickMetadata) : undefined;
  if (metadata?.kind !== "chunk" || !pick?.pickedPoint) {
    return null;
  }

  const [chunkX, chunkZ] = metadata.chunkId.split(":").map(Number);
  const chunk = getChunkAt(map, chunkX, chunkZ);
  if (!chunk) {
    return null;
  }

  const maxLocal = Math.max(0, chunk.size - EDGE_EPSILON);
  const localX = clamp(pick.pickedPoint.x - chunk.x * chunk.size, 0, maxLocal);
  const localZ = clamp(pick.pickedPoint.z - chunk.z * chunk.size, 0, maxLocal);
  const resolution = getChunkResolution(chunk);
  const column = clamp(Math.floor((localX / chunk.size) * (resolution - 1)), 0, resolution - 1);
  const row = clamp(Math.floor((localZ / chunk.size) * (resolution - 1)), 0, resolution - 1);
  const worldX = chunk.x * chunk.size + localX;
  const worldZ = chunk.z * chunk.size + localZ;

  return {
    chunkId: chunk.id,
    row,
    column,
    localX,
    localZ,
    worldX,
    worldY: getHeightAt(map, worldX, worldZ) + 1,
    worldZ,
  };
}
