import type { MapAsset, Vector3Like } from "@villages/shared";
import { FULL_CIRCLE_RADIANS, WANDER_TARGET_THRESHOLD } from "../../constants";
import { moveNpcToward, type NpcBehaviorStrategy } from "./npc-behavior-strategy";

/**
 * Wandering NPC behavior that picks random destination points within a radius of home.
 */
export class WanderingBehavior implements NpcBehaviorStrategy {
  private readonly home: Vector3Like;
  private readonly radius: number;
  private target: Vector3Like | null = null;

  constructor(home: Vector3Like, radius: number) {
    this.home = { ...home };
    this.radius = radius;
  }

  public step(position: Vector3Like, deltaSeconds: number, map: MapAsset): void {
    if (!this.target) {
      this.target = this.nextTarget();
    }

    const distance = moveNpcToward(position, this.target, deltaSeconds, map);
    if (distance < WANDER_TARGET_THRESHOLD) {
      this.target = this.nextTarget();
    }
  }

  private nextTarget(): Vector3Like {
    const angle = Math.random() * FULL_CIRCLE_RADIANS;
    const distance = Math.random() * this.radius;
    return {
      x: this.home.x + Math.cos(angle) * distance,
      y: this.home.y,
      z: this.home.z + Math.sin(angle) * distance,
    };
  }
}
