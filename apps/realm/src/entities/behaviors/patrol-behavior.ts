import type { MapAsset, Vector3Like } from "@villages/shared";
import { PATROL_WAYPOINT_THRESHOLD } from "../../constants";
import { moveNpcToward, type NpcBehaviorStrategy } from "./npc-behavior-strategy";

/**
 * Patrol NPC behavior that cycles sequentially across configured waypoints.
 */
export class PatrolBehavior implements NpcBehaviorStrategy {
  private readonly points: Vector3Like[];
  private patrolIndex: number;

  constructor(points: readonly Vector3Like[]) {
    this.points = points.map((point) => ({ ...point }));
    this.patrolIndex = this.points.length > 0 ? 1 % this.points.length : 0;
  }

  public step(position: Vector3Like, deltaSeconds: number, map: MapAsset): void {
    if (this.points.length === 0) {
      return;
    }

    const target = this.points[this.patrolIndex];
    const distance = moveNpcToward(position, target, deltaSeconds, map);
    if (distance < PATROL_WAYPOINT_THRESHOLD) {
      this.patrolIndex = (this.patrolIndex + 1) % this.points.length;
    }
  }
}
