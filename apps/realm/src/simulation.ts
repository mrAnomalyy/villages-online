import type { EntitySnapshot, MapAsset, MapNpcDefinition } from "@villages/shared";
import { resolveChunkIdForPosition } from "@villages/world";
import { NpcActor } from "./entities/npc-actor";
import { PlayerActor } from "./entities/player-actor";
import { WorldSimulation } from "./simulation/world-simulation";
import type { PlayerEntity } from "./types";

export { NpcActor, PlayerActor, WorldSimulation };

export function applyMovement(entity: PlayerEntity, deltaSeconds: number, map: MapAsset): void {
  PlayerActor.stepMovement(entity, deltaSeconds, map);
}

export function applyJump(entity: PlayerEntity, map: MapAsset): void {
  PlayerActor.tryJump(entity, map);
}

export function createNpc(definition: MapNpcDefinition, map: MapAsset): NpcActor {
  return NpcActor.fromDefinition(definition, map);
}

export function stepNpc(entity: NpcActor, deltaSeconds: number, map: MapAsset): void {
  entity.step(deltaSeconds, map);
}

export function withChunk(
  snapshot: Omit<EntitySnapshot, "chunkId">,
  chunkSize?: number
): EntitySnapshot {
  return {
    ...snapshot,
    chunkId: resolveChunkIdForPosition(snapshot.position.x, snapshot.position.z, chunkSize),
  };
}
