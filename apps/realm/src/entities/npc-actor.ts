import type { MapAsset, MapNpcDefinition, Vector3Like } from "@villages/shared";
import { getHeightAt } from "@villages/world";
import { ENTITY_CENTER_HEIGHT_OFFSET } from "../constants";
import { BaseEntity, type BaseEntityOptions } from "./base-entity";
import { NpcBehaviorFactory } from "./behaviors/npc-behavior-factory";
import type { NpcBehaviorStrategy } from "./behaviors/npc-behavior-strategy";

export interface NpcActorOptions extends BaseEntityOptions {
  behavior: NpcBehaviorStrategy;
}

/**
 * Authoritative NPC simulation entity delegating movement to a behavior strategy.
 */
export class NpcActor extends BaseEntity {
  protected readonly kind = "npc" as const;

  private readonly behavior: NpcBehaviorStrategy;

  constructor(options: NpcActorOptions) {
    super(options);
    this.behavior = options.behavior;
  }

  public static fromDefinition(definition: MapNpcDefinition, map: MapAsset): NpcActor {
    const groundedPosition: Vector3Like = {
      x: definition.position.x,
      y:
        getHeightAt(map, definition.position.x, definition.position.z) +
        ENTITY_CENTER_HEIGHT_OFFSET,
      z: definition.position.z,
    };
    const behavior = NpcBehaviorFactory.create(definition.behavior, definition.position);
    return new NpcActor({
      id: definition.id,
      label: definition.label,
      position: groundedPosition,
      velocityY: 0,
      behavior,
    });
  }

  public step(deltaSeconds: number, map: MapAsset): void {
    this.behavior.step(this.position, deltaSeconds, map);
  }
}
