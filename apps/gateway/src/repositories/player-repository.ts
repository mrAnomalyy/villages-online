import type { Pool } from "pg";

export interface PlayerAuthRow {
  id: string;
  nickname: string;
  token_hash: string;
}

export interface PlayerIdentityRow {
  id: string;
  nickname: string;
}

export class PlayerRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  public async findByNickname(nickname: string): Promise<PlayerAuthRow | null> {
    const result = await this.pool.query<PlayerAuthRow>(
      "SELECT id, nickname, token_hash FROM players WHERE nickname = $1",
      [nickname]
    );
    return result.rows[0] ?? null;
  }

  public async findByTokenHash(tokenHash: string): Promise<PlayerIdentityRow | null> {
    const result = await this.pool.query<PlayerIdentityRow>(
      "SELECT id, nickname FROM players WHERE token_hash = $1",
      [tokenHash]
    );
    if (!result.rowCount || result.rowCount === 0) {
      return null;
    }
    return result.rows[0] ?? null;
  }

  public async findNicknameById(playerId: string): Promise<string | null> {
    const result = await this.pool.query<{ nickname: string }>(
      "SELECT nickname FROM players WHERE id = $1",
      [playerId]
    );
    if (result.rowCount === 0) {
      return null;
    }
    return result.rows[0]?.nickname ?? null;
  }

  public async create(playerId: string, nickname: string, tokenHash: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO players (id, nickname, token_hash)
       VALUES ($1, $2, $3)`,
      [playerId, nickname, tokenHash]
    );
  }
}
