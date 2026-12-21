import type { Pool } from "pg";
import type {
  CharacterAppearance,
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
  Vector3Like,
} from "@villages/shared";
import { DEFAULT_BODY_TYPE, DEFAULT_SPAWN, DEFAULT_VELOCITY_Y } from "../config";
import { parseJsonObject } from "../utils/json-parser";
import type {
  CharacterProfileRow,
  CharacterRealmRow,
  CreateRealmCharacterInput,
  PositionSourceRow,
  RealmAccountScope,
  RealmScope,
  SaveProfileInput,
  UpdateRealmCharacterInput,
} from "./character-types";

export type {
  CharacterProfileRow,
  CharacterRealmRow,
  CreateRealmCharacterInput,
  RealmAccountScope,
  RealmScope,
  SaveProfileInput,
  UpdateRealmCharacterInput,
};

export class CharacterRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  public async findFirstIdByAccountTokenHash(tokenHash: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      "SELECT id FROM characters WHERE account_token_hash = $1 LIMIT 1",
      [tokenHash]
    );
    if (!result.rowCount || result.rowCount === 0) {
      return null;
    }
    return result.rows[0]?.id ?? null;
  }

  public async findAllByAccountTokenHash(tokenHash: string): Promise<CharacterProfileRow[]> {
    const result = await this.pool.query<CharacterProfileRow>(
      `SELECT id, name, realm_id, appearance, last_position, created_at, updated_at
       FROM characters
       WHERE account_token_hash = $1
       ORDER BY created_at ASC`,
      [tokenHash]
    );
    return result.rows;
  }

  public findById(characterId: string): Promise<CharacterProfileRow | null>;
  public findById(characterId: string, scope: RealmAccountScope): Promise<CharacterRealmRow | null>;
  public async findById(
    characterId: string,
    scope?: RealmAccountScope
  ): Promise<CharacterProfileRow | CharacterRealmRow | null> {
    if (!scope) {
      const result = await this.pool.query<CharacterProfileRow>(
        `SELECT id, account_token_hash, name, realm_id, appearance, last_position, created_at, updated_at
         FROM characters
         WHERE id = $1`,
        [characterId]
      );
      return result.rows[0] ?? null;
    }
    if (scope.realmId) {
      return this.findScopedInRealm(characterId, { ...scope, realmId: scope.realmId });
    }
    return this.findScopedAnyRealm(characterId, scope);
  }

  public async findLatestInRealm(scope: RealmScope): Promise<CharacterRealmRow | null> {
    const result = await this.pool.query<CharacterRealmRow>(
      `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, velocity_y, name, appearance, last_position
       FROM characters
       WHERE realm_id = $1
         AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 1`,
      [scope.realmId, scope.playerId, scope.tokenHash]
    );
    return result.rows[0] ?? null;
  }

  public async createProfile(input: SaveProfileInput): Promise<CharacterProfileRow> {
    const pos = input.lastPosition ?? DEFAULT_SPAWN;
    const inserted = await this.pool.query<CharacterProfileRow>(
      `INSERT INTO characters (
         id, account_token_hash, name, appearance, last_position,
         player_id, nickname_snapshot, body_type, position_x, position_y, position_z,
         realm_id, velocity_y, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id, name, realm_id, appearance, last_position, created_at, updated_at`,
      [
        input.id,
        input.tokenHash,
        input.name,
        JSON.stringify(input.appearance),
        input.lastPosition ? JSON.stringify(input.lastPosition) : null,
        input.playerId,
        input.name,
        input.bodyType ?? DEFAULT_BODY_TYPE,
        pos.x,
        pos.y,
        pos.z,
        input.realmId,
      ]
    );
    return inserted.rows[0];
  }

  public async updateProfile(input: SaveProfileInput): Promise<CharacterProfileRow> {
    const pos = input.lastPosition;
    const updated = await this.pool.query<CharacterProfileRow>(
      `UPDATE characters
       SET name = $1,
           nickname_snapshot = $1,
           appearance = $2,
           body_type = COALESCE($3, body_type),
           last_position = COALESCE($4, last_position),
           position_x = COALESCE($5, position_x),
           position_y = COALESCE($6, position_y),
           position_z = COALESCE($7, position_z),
           player_id = COALESCE(player_id, $8),
           realm_id = COALESCE(realm_id, $11),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9 AND account_token_hash = $10
       RETURNING id, name, realm_id, appearance, last_position, created_at, updated_at`,
      [
        input.name,
        JSON.stringify(input.appearance),
        input.bodyType,
        pos ? JSON.stringify(pos) : null,
        pos ? pos.x : null,
        pos ? pos.y : null,
        pos ? pos.z : null,
        input.playerId,
        input.id,
        input.tokenHash,
        input.realmId,
      ]
    );
    return updated.rows[0];
  }

  public async createRealmCharacter(input: CreateRealmCharacterInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO characters (
         id, player_id, realm_id, nickname_snapshot, body_type,
         position_x, position_y, position_z, velocity_y,
         account_token_hash, name, appearance, last_position,
         created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        input.id,
        input.playerId,
        input.realmId,
        input.nickname,
        input.bodyType,
        DEFAULT_SPAWN.x,
        DEFAULT_SPAWN.y,
        DEFAULT_SPAWN.z,
        DEFAULT_VELOCITY_Y,
        input.tokenHash,
        input.nickname,
        JSON.stringify({ bodyType: input.bodyType }),
        JSON.stringify({ ...DEFAULT_SPAWN }),
      ]
    );
  }

  public async updateRealmCharacter(input: UpdateRealmCharacterInput): Promise<void> {
    await this.pool.query(
      `UPDATE characters
       SET player_id = COALESCE(player_id, $1),
           realm_id = COALESCE(realm_id, $2),
           nickname_snapshot = $3,
           body_type = $4,
           name = COALESCE(NULLIF(name, ''), $3),
           appearance = $5,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $6`,
      [
        input.playerId,
        input.realmId,
        input.nickname,
        input.bodyType,
        JSON.stringify(input.appearance),
        input.id,
      ]
    );
  }

  public toProfile(row: CharacterProfileRow): CharacterProfile {
    const appearance = parseJsonObject<CharacterAppearance>(row.appearance, {});
    const lastPosition =
      parseJsonObject<Vector3Like | null>(row.last_position, null) ??
      this.extractStoredPosition(row);
    const realmId = row.realm_id ?? null;

    return {
      id: row.id,
      name: row.name,
      realmId,
      realm_id: realmId,
      appearance,
      last_position: lastPosition,
      lastPosition,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  public toRealmSummary(
    row: CharacterRealmRow,
    playerId: string,
    fallbackRealmId: string
  ): CharacterSummary {
    const appearance = parseJsonObject<{ bodyType?: CharacterBodyType }>(row.appearance, {});
    const bodyType = (appearance.bodyType ??
      row.body_type ??
      DEFAULT_BODY_TYPE) as CharacterBodyType;
    return {
      id: row.id,
      playerId,
      realmId: row.realm_id ?? fallbackRealmId,
      nickname: row.name ?? row.nickname_snapshot ?? "",
      bodyType,
      position: this.resolvePosition(row),
    };
  }

  public resolvePosition(row: PositionSourceRow): Vector3Like {
    const lastPosition = parseJsonObject<Partial<Vector3Like> | null>(row.last_position, null);
    return {
      x: this.pickFiniteCoord(row.position_x, lastPosition?.x, DEFAULT_SPAWN.x),
      y: this.pickFiniteCoord(row.position_y, lastPosition?.y, DEFAULT_SPAWN.y),
      z: this.pickFiniteCoord(row.position_z, lastPosition?.z, DEFAULT_SPAWN.z),
    };
  }

  private async findScopedInRealm(
    characterId: string,
    scope: RealmScope
  ): Promise<CharacterRealmRow | null> {
    const result = await this.pool.query<CharacterRealmRow>(
      `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, velocity_y, name, appearance, last_position
       FROM characters
       WHERE id = $1
         AND realm_id = $2
         AND (player_id = $3 OR (player_id IS NULL AND account_token_hash = $4))
       LIMIT 1`,
      [characterId, scope.realmId, scope.playerId, scope.tokenHash]
    );
    return result.rows[0] ?? null;
  }

  private async findScopedAnyRealm(
    characterId: string,
    scope: RealmAccountScope
  ): Promise<CharacterRealmRow | null> {
    const result = await this.pool.query<CharacterRealmRow>(
      `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, name, appearance, last_position
       FROM characters
       WHERE id = $1
         AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
       LIMIT 1`,
      [characterId, scope.playerId, scope.tokenHash]
    );
    return result.rows[0] ?? null;
  }

  private extractStoredPosition(row: CharacterProfileRow): Vector3Like | null {
    const { position_x: rx, position_y: ry, position_z: rz } = row;
    if (
      rx === null ||
      rx === undefined ||
      ry === null ||
      ry === undefined ||
      rz === null ||
      rz === undefined
    ) {
      return null;
    }
    const [x, y, z] = [Number(rx), Number(ry), Number(rz)];
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
  }

  private pickFiniteCoord(primary: unknown, secondary: unknown, fallback: number): number {
    for (const candidate of [primary, secondary]) {
      if (candidate !== null && candidate !== undefined) {
        const value = Number(candidate);
        if (Number.isFinite(value)) {
          return value;
        }
      }
    }
    return fallback;
  }
}
