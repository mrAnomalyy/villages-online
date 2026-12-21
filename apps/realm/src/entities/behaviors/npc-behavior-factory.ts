import type { NpcBehavior, Vector3Like } from "@villages/shared";
import type { NpcBehaviorStrategy } from "./npc-behavior-strategy";
import { PatrolBehavior } from "./patrol-behavior";
import { StandingBehavior } from "./standing-behavior";
import { WanderingBehavior } from "./wandering-behavior";

type BehaviorBuilder<T extends NpcBehavior["type"]> = (
  behavior: Extract<NpcBehavior, { type: T }>,
  home: Vector3Like
) => NpcBehaviorStrategy;

type BehaviorBuilderMap = {
  [K in NpcBehavior["type"]]: BehaviorBuilder<K>;
};

const BEHAVIOR_BUILDERS: BehaviorBuilderMap = {
  standing: () => new StandingBehavior(),
  patrol: (behavior) => new PatrolBehavior(behavior.points),
  wandering: (behavior, home) => new WanderingBehavior(home, behavior.radius),
};

/**
 * Maps serialized map NPC behavior definitions to concrete runtime strategies.
 */
export class NpcBehaviorFactory {
  public static create(behavior: NpcBehavior, home: Vector3Like): NpcBehaviorStrategy {
    const builder = BEHAVIOR_BUILDERS[behavior.type] as BehaviorBuilder<typeof behavior.type>;
    return builder(behavior, home);
  }
}
