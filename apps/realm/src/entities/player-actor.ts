import {
  GRAVITY,
  JUMP_VELOCITY,
  PLAYER_SPEED,
  type CharacterBodyType,
  type MapAsset,
  type Vector3Like,
} from "@villages/shared";
import { getHeightAt } from "@villages/world";
import { ENTITY_CENTER_HEIGHT_OFFSET, GROUND_SNAP_EPSILON } from "../constants";
import type { PlayerEntity } from "../types";
import { BaseEntity, type BaseEntityOptions } from "./base-entity";

export interface PlayerActorOptions extends BaseEntityOptions {
  playerId: string;
  bodyType: CharacterBodyType;
  direction?: { x: number; z: number };
}

/**
 * Authoritative player simulation entity supporting movement, gravity, and jumping.
 */
export class PlayerActor extends BaseEntity implements PlayerEntity {
  public readonly playerId: string;
  public readonly bodyType: CharacterBodyType;
  public direction: { x: number; z: number };

  protected readonly kind = "player" as const;

  constructor(options: PlayerActorOptions) {
    super(options);
    this.playerId = options.playerId;
    this.bodyType = options.bodyType;
    this.direction = options.direction ? { ...options.direction } : { x: 0, z: 0 };
  }

  public static stepMovement(entity: PlayerEntity, deltaSeconds: number, map: MapAsset): void {
    entity.position.x += entity.direction.x * PLAYER_SPEED * deltaSeconds;
    entity.position.z += entity.direction.z * PLAYER_SPEED * deltaSeconds;

    entity.velocityY -= GRAVITY * deltaSeconds;
    entity.position.y += entity.velocityY * deltaSeconds;

    const ground = PlayerActor.getGroundHeight(map, entity.position);
    if (entity.position.y <= ground) {
      entity.position.y = ground;
      entity.velocityY = 0;
    }
  }

  public static tryJump(entity: PlayerEntity, map: MapAsset): void {
    const ground = PlayerActor.getGroundHeight(map, entity.position);
    if (Math.abs(entity.position.y - ground) < GROUND_SNAP_EPSILON) {
      entity.velocityY = JUMP_VELOCITY;
    }
  }

  private static getGroundHeight(map: MapAsset, position: Vector3Like): number {
    return getHeightAt(map, position.x, position.z) + ENTITY_CENTER_HEIGHT_OFFSET;
  }

  public applyMovement(deltaSeconds: number, map: MapAsset): void {
    PlayerActor.stepMovement(this, deltaSeconds, map);
  }

  public applyJump(map: MapAsset): void {
    PlayerActor.tryJump(this, map);
  }

  public setDirection(direction: { x: number; z: number }): void {
    this.direction = { x: direction.x, z: direction.z };
  }

  protected override getBodyType(): CharacterBodyType {
    return this.bodyType;
  }
}
