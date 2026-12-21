import type { MapAsset, Vector3Like } from "@villages/shared";
import { groundNpcPosition, type NpcBehaviorStrategy } from "./npc-behavior-strategy";

/**
 * Stationary NPC behavior that keeps the actor grounded on terrain updates.
 */
export class StandingBehavior implements NpcBehaviorStrategy {
  public step(position: Vector3Like, _deltaSeconds: number, map: MapAsset): void {
    groundNpcPosition(position, map);
  }
}
