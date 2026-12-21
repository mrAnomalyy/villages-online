import type { Pool } from "pg";
import type { MapAsset } from "@villages/shared";
import { parseJsonObject } from "../utils/json-parser";

export interface MapSummary {
  id: string;
  name: string;
  owner_id: string | null;
  chunk_count?: number;
  chunkCount?: number;
  updated_at: string | Date;
}

interface MapSummaryRow {
  id: string;
  name: string;
  owner_id: string | null;
  chunk_count?: number | string | null;
  updated_at: Date | string;
}

export class MapRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  public async exists(mapId: string): Promise<boolean> {
    const existing = await this.pool.query<{ id: string }>(
      "SELECT id FROM world_maps WHERE id = $1",
      [mapId]
    );
    return (existing.rowCount ?? 0) > 0;
  }

  public async upsert(map: MapAsset, ownerId: string | null): Promise<void> {
    await this.pool.query(
      `INSERT INTO world_maps (id, name, owner_id, data, created_at, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE
       SET name = EXCLUDED.name,
           owner_id = COALESCE(EXCLUDED.owner_id, world_maps.owner_id),
           data = EXCLUDED.data,
           updated_at = CURRENT_TIMESTAMP`,
      [map.mapId, map.name, ownerId, JSON.stringify(map)]
    );
  }

  public async listSummaries(): Promise<MapSummary[]> {
    const result = await this.pool.query<MapSummaryRow>(
      `SELECT id, name, owner_id, jsonb_array_length(COALESCE(data->'chunks', '[]'::jsonb)) AS chunk_count, updated_at
       FROM world_maps
       ORDER BY updated_at DESC`
    );

    return result.rows.map((row) => {
      const count =
        row.chunk_count !== null && row.chunk_count !== undefined ? Number(row.chunk_count) : 0;
      return {
        id: row.id,
        name: row.name,
        owner_id: row.owner_id,
        chunk_count: count,
        chunkCount: count,
        updated_at: row.updated_at,
      };
    });
  }

  public async findDataById(mapId: string): Promise<MapAsset | null> {
    const result = await this.pool.query<{ data: unknown }>(
      "SELECT data FROM world_maps WHERE id = $1",
      [mapId]
    );
    if (!result.rowCount || result.rowCount === 0) {
      return null;
    }
    return parseJsonObject<MapAsset | null>(result.rows[0]?.data, null);
  }
}
