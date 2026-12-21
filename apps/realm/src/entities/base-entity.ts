import type { CharacterBodyType, EntitySnapshot, Vector3Like } from "@villages/shared";
import { resolveChunkIdForPosition } from "@villages/world";

export interface BaseEntityOptions {
  id: string;
  label: string;
  position: Vector3Like;
  velocityY?: number;
}

/**
 * Base simulation actor with position, vertical velocity, and snapshot serialization.
 */
export abstract class BaseEntity {
  public readonly id: string;
  public readonly label: string;
  public position: Vector3Like;
  public velocityY: number;

  protected abstract readonly kind: EntitySnapshot["kind"];

  constructor(options: BaseEntityOptions) {
    this.id = options.id;
    this.label = options.label;
    this.position = { ...options.position };
    this.velocityY = options.velocityY ?? 0;
  }

  public toSnapshot(chunkSize: number): EntitySnapshot {
    const snapshot: EntitySnapshot = {
      id: this.id,
      kind: this.kind,
      label: this.label,
      position: { ...this.position },
      velocityY: this.velocityY,
      chunkId: this.getChunkId(chunkSize),
    };
    const bodyType = this.getBodyType();
    if (bodyType !== undefined) {
      snapshot.bodyType = bodyType;
    }
    return snapshot;
  }

  public getChunkId(chunkSize: number): string {
    return resolveChunkIdForPosition(this.position.x, this.position.z, chunkSize);
  }

  protected getBodyType(): CharacterBodyType | undefined {
    return undefined;
  }
}
