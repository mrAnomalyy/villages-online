import { TICK_RATE, type EntitySnapshot, type MapAsset } from "@villages/shared";
import type { BaseEntity } from "../entities/base-entity";
import { NpcActor } from "../entities/npc-actor";
import type { PlayerActor } from "../entities/player-actor";
import { get3x3ChunkIds, SpatialGrid } from "../spatial-grid";

export interface VisibleSnapshotsResult {
  self: EntitySnapshot;
  entities: EntitySnapshot[];
  inRangeEntityIds: Set<string>;
}

/**
 * Owns authoritative world simulation state, entity ticking, and spatial AoI queries.
 */
export class WorldSimulation {
  private worldMap: MapAsset;
  private readonly players = new Map<string, PlayerActor>();
  private npcs: NpcActor[] = [];
  private readonly spatialGrid = new SpatialGrid();

  constructor(initialMap: MapAsset) {
    this.worldMap = initialMap;
    this.spawnNpcs();
  }

  public get map(): MapAsset {
    return this.worldMap;
  }

  public addPlayer(player: PlayerActor): void {
    this.players.set(player.id, player);
    this.indexEntity(player);
  }

  public removePlayer(characterId: string): PlayerActor | undefined {
    const player = this.players.get(characterId);
    this.players.delete(characterId);
    this.spatialGrid.remove(characterId);
    return player;
  }

  public getPlayer(characterId: string): PlayerActor | undefined {
    return this.players.get(characterId);
  }

  public getPlayers(): Map<string, PlayerActor> {
    return this.players;
  }

  public applyJump(characterId: string): void {
    const player = this.players.get(characterId);
    if (player) {
      player.applyJump(this.worldMap);
    }
  }

  public tick(deltaSeconds = 1 / TICK_RATE): void {
    for (const player of this.players.values()) {
      player.applyMovement(deltaSeconds, this.worldMap);
      this.indexEntity(player);
    }
    for (const npc of this.npcs) {
      npc.step(deltaSeconds, this.worldMap);
      this.indexEntity(npc);
    }
  }

  public reloadMap(nextMap: MapAsset): void {
    for (const npc of this.npcs) {
      this.spatialGrid.remove(npc.id);
    }
    this.worldMap = nextMap;
    this.spawnNpcs();
    for (const player of this.players.values()) {
      this.indexEntity(player);
    }
  }

  public buildSnapshotIndex(): Map<string, EntitySnapshot> {
    const snapshots = new Map<string, EntitySnapshot>();
    const chunkSize = this.worldMap.chunkSize;
    for (const player of this.players.values()) {
      snapshots.set(player.id, player.toSnapshot(chunkSize));
    }
    for (const npc of this.npcs) {
      snapshots.set(npc.id, npc.toSnapshot(chunkSize));
    }
    return snapshots;
  }

  public getVisibleSnapshotsFor(
    characterId: string,
    snapshotIndex?: ReadonlyMap<string, EntitySnapshot>
  ): VisibleSnapshotsResult | null {
    const player = this.players.get(characterId);
    if (!player) {
      return null;
    }

    const snapshots = snapshotIndex ?? this.buildSnapshotIndex();
    const self = snapshots.get(characterId) ?? player.toSnapshot(this.worldMap.chunkSize);
    const inRangeEntityIds = this.spatialGrid.getEntitiesInChunks(get3x3ChunkIds(self.chunkId));
    inRangeEntityIds.delete(characterId);

    const entities: EntitySnapshot[] = [];
    for (const entityId of inRangeEntityIds) {
      const entitySnapshot = snapshots.get(entityId);
      if (entitySnapshot) {
        entities.push(entitySnapshot);
      }
    }

    return { self, entities, inRangeEntityIds };
  }

  private spawnNpcs(): void {
    this.npcs = this.worldMap.npcs.map((definition) =>
      NpcActor.fromDefinition(definition, this.worldMap)
    );
    for (const npc of this.npcs) {
      this.indexEntity(npc);
    }
  }

  private indexEntity(entity: BaseEntity): void {
    this.spatialGrid.update(entity.id, entity.getChunkId(this.worldMap.chunkSize));
  }
}
