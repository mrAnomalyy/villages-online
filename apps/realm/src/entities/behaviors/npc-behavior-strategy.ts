import type { MapAsset, Vector3Like } from "@villages/shared";
import { getHeightAt } from "@villages/world";
import {
  ENTITY_CENTER_HEIGHT_OFFSET,
  NPC_MOVE_SPEED,
  NPC_STOP_DISTANCE_EPSILON,
} from "../../constants";

export interface NpcBehaviorStrategy {
  step(position: Vector3Like, deltaSeconds: number, map: MapAsset): void;
}

export function groundNpcPosition(position: Vector3Like, map: MapAsset): void {
  position.y = getHeightAt(map, position.x, position.z) + ENTITY_CENTER_HEIGHT_OFFSET;
}

export function moveNpcToward(
  position: Vector3Like,
  target: Vector3Like,
  deltaSeconds: number,
  map: MapAsset
): number {
  const dx = target.x - position.x;
  const dz = target.z - position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < NPC_STOP_DISTANCE_EPSILON) {
    groundNpcPosition(position, map);
    return distance;
  }

  position.x += (dx / distance) * NPC_MOVE_SPEED * deltaSeconds;
  position.z += (dz / distance) * NPC_MOVE_SPEED * deltaSeconds;
  groundNpcPosition(position, map);
  return distance;
}
