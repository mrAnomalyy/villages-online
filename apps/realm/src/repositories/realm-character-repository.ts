import type { CharacterBodyType, MapAsset } from "@villages/shared";
import { getHeightAt } from "@villages/world";
import type { Pool } from "pg";
import { ENTITY_CENTER_HEIGHT_OFFSET } from "../constants";
import { PlayerActor } from "../entities/player-actor";

interface CharacterRow {
  id: string;
  player_id: string;
  nickname_snapshot: string;
  body_type: CharacterBodyType;
  position_x: number | string;
  position_y: number | string;
  position_z: number | string;
  velocity_y: number | string;
}

/**
 * Persists and loads player character state in PostgreSQL for a specific realm.
 */
export class RealmCharacterRepository {
  constructor(
    private readonly pool: Pick<Pool, "query">,
    private readonly realmId: string
  ) {}

  public async loadCharacter(characterId: string, map: MapAsset): Promise<PlayerActor | null> {
    const result = await this.pool.query<CharacterRow>(
      `SELECT c.id, c.player_id, c.nickname_snapshot, c.body_type, c.position_x, c.position_y, c.position_z, c.velocity_y
       FROM characters c
       WHERE c.id = $1 AND c.realm_id = $2`,
      [characterId, this.realmId]
    );

    if (result.rowCount === 0) {
      return null;
    }

    const row = result.rows[0];
    const x = Number(row.position_x);
    const z = Number(row.position_z);
    return new PlayerActor({
      id: row.id,
      playerId: row.player_id,
      label: row.nickname_snapshot,
      bodyType: row.body_type,
      position: {
        x,
        y: getHeightAt(map, x, z) + ENTITY_CENTER_HEIGHT_OFFSET,
        z,
      },
      velocityY: Number(row.velocity_y),
    });
  }

  public async persistCharacter(character: PlayerActor): Promise<void> {
    await this.pool.query(
      `UPDATE characters
       SET position_x = $1, position_y = $2, position_z = $3, velocity_y = $4, updated_at = NOW()
       WHERE id = $5`,
      [
        character.position.x,
        character.position.y,
        character.position.z,
        character.velocityY,
        character.id,
      ]
    );
  }
}
