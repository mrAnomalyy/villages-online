import crypto from "node:crypto";
import type { Request, Response, Router } from "express";
import express from "express";
import type { Pool } from "pg";
import type { CharacterAppearance, CharacterProfile, Vector3Like } from "@villages/shared";
import { sanitizeNickname } from "@villages/shared";
import { hashToken } from "./auth";
import { getRealmById } from "./realms";

export type { CharacterProfile, CharacterAppearance };

type CharacterRow = {
  id: string;
  name: string;
  realm_id?: string | null;
  appearance: unknown;
  last_position: unknown;
  created_at: Date | string;
  updated_at: Date | string;
};

type ParsedPositionResult = { ok: true; value: Vector3Like | null } | { ok: false; error: string };

function parseJsonValue<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) {
    return fallback;
  }
  if (typeof raw === "string") {
    return JSON.parse(raw) as T;
  }
  return raw as T;
}

/**
 * Validates that a supplied lastPosition payload contains finite numeric (x, y, z)
 * coordinates before persisting to DOUBLE PRECISION database columns.
 */
function parseLastPosition(raw: unknown): ParsedPositionResult {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }

  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "lastPosition must be an object or null." };
  }

  const candidate = raw as Record<string, unknown>;
  const { x, y, z } = candidate;
  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    typeof z !== "number" ||
    !Number.isFinite(z)
  ) {
    return {
      ok: false,
      error: "lastPosition coordinates (x, y, z) must be finite numbers.",
    };
  }

  return { ok: true, value: { x, y, z } };
}

function formatCharacterProfile(row: CharacterRow): CharacterProfile {
  const appearance = parseJsonValue<CharacterAppearance>(row.appearance, {});
  const lastPosition = parseJsonValue<Vector3Like | null>(row.last_position, null);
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

export function extractBearerToken(req: Request): string | null {
  const header = req.header("authorization") || req.header("Authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Authenticates a Bearer token against the players table first, falling back
 * to existing character ownership hashes when a player row is absent.
 */
export async function authenticateSession(
  pool: Pool,
  req: Request
): Promise<{ token: string; tokenHash: string; playerId?: string; nickname?: string } | null> {
  const token = extractBearerToken(req);
  if (!token) {
    return null;
  }

  const tokenHash = hashToken(token);

  try {
    const playerResult = await pool.query<{ id: string; nickname: string }>(
      "SELECT id, nickname FROM players WHERE token_hash = $1",
      [tokenHash]
    );

    if (playerResult.rowCount && playerResult.rowCount > 0) {
      return {
        token,
        tokenHash,
        playerId: playerResult.rows[0].id,
        nickname: playerResult.rows[0].nickname,
      };
    }
  } catch {
    // Allow fallback lookup by character account_token_hash if players query fails.
  }

  try {
    const charResult = await pool.query<{ id: string }>(
      "SELECT id FROM characters WHERE account_token_hash = $1 LIMIT 1",
      [tokenHash]
    );

    if (charResult.rowCount && charResult.rowCount > 0) {
      return {
        token,
        tokenHash,
      };
    }
  } catch {
    // Treat lookup failure as unauthenticated.
  }

  return null;
}

export function createCharactersRouter(pool: Pool): Router {
  const router = express.Router();

  // GET /api/characters/me: Lists all saved character profiles for the authenticated account.
  router.get("/me", async (req: Request, res: Response) => {
    const auth = await authenticateSession(pool, req);
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    try {
      const result = await pool.query<CharacterRow>(
        `SELECT id, name, realm_id, appearance, last_position, created_at, updated_at
         FROM characters
         WHERE account_token_hash = $1
         ORDER BY created_at ASC`,
        [auth.tokenHash]
      );

      res.status(200).json(result.rows.map(formatCharacterProfile));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to retrieve characters.",
      });
    }
  });

  // POST /api/characters: Creates a new character (server UUID) or updates an owned character by id.
  router.post("/", async (req: Request, res: Response) => {
    const auth = await authenticateSession(pool, req);
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      res.status(400).json({ error: "Invalid payload: request body must be an object." });
      return;
    }

    const rawName = req.body.name ?? req.body.nickname;
    if (typeof rawName !== "string" || rawName.trim().length === 0) {
      res.status(400).json({ error: "Character name or nickname is required." });
      return;
    }

    const name = sanitizeNickname(rawName);
    if (name.length < 1 || name.length > 64) {
      res.status(400).json({ error: "Character name must be between 1 and 64 characters." });
      return;
    }

    const appearance = req.body.appearance ?? {};
    if (typeof appearance !== "object" || appearance === null || Array.isArray(appearance)) {
      res.status(400).json({ error: "appearance must be an object." });
      return;
    }

    const parsedPos = parseLastPosition(req.body.lastPosition ?? req.body.last_position);
    if (!parsedPos.ok) {
      res.status(400).json({ error: parsedPos.error });
      return;
    }
    const lastPosition = parsedPos.value;

    const requestedId =
      typeof req.body.id === "string" && req.body.id.trim().length > 0 ? req.body.id.trim() : null;

    if (req.body.id !== undefined && !requestedId) {
      res.status(400).json({ error: "id, if provided, must be a non-empty string." });
      return;
    }

    if (requestedId && requestedId.length > 64) {
      res.status(400).json({ error: "id exceeds maximum length of 64 characters." });
      return;
    }

    const rawRealmId = req.body.realmId;
    let realmId: string | null = null;
    if (rawRealmId !== undefined && rawRealmId !== null) {
      if (typeof rawRealmId !== "string" || rawRealmId.trim().length === 0) {
        res.status(400).json({ error: "realmId, if provided, must be a non-empty string." });
        return;
      }
      realmId = rawRealmId.trim();
      if (!getRealmById(realmId)) {
        res.status(400).json({ error: `Unknown realm '${realmId}'.` });
        return;
      }
    }

    const appearanceBodyType =
      "bodyType" in appearance && typeof appearance.bodyType === "string"
        ? appearance.bodyType
        : null;

    try {
      // Explicit id indicates an update to an existing character; reject unknown or unowned IDs.
      if (requestedId) {
        const existing = await pool.query<{
          id: string;
          account_token_hash: string;
          realm_id?: string | null;
        }>("SELECT id, account_token_hash, realm_id FROM characters WHERE id = $1", [requestedId]);

        if (!existing.rowCount || existing.rowCount === 0) {
          res.status(404).json({ error: `Character '${requestedId}' not found.` });
          return;
        }

        const existingRow = existing.rows[0];
        if (existingRow.account_token_hash !== auth.tokenHash) {
          res.status(403).json({ error: "Forbidden: You do not own this character." });
          return;
        }

        if (realmId && existingRow.realm_id && existingRow.realm_id !== realmId) {
          res.status(409).json({ error: "Conflict: Character belongs to a different realm." });
          return;
        }

        const updated = await pool.query<CharacterRow>(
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
            name,
            JSON.stringify(appearance),
            appearanceBodyType,
            lastPosition ? JSON.stringify(lastPosition) : null,
            lastPosition ? lastPosition.x : null,
            lastPosition ? lastPosition.y : null,
            lastPosition ? lastPosition.z : null,
            auth.playerId ?? null,
            requestedId,
            auth.tokenHash,
            realmId,
          ]
        );

        const profile = formatCharacterProfile(updated.rows[0]);
        res.status(200).json({
          success: true,
          characterId: profile.id,
          id: profile.id,
          character: profile,
        });
        return;
      }

      // Create new character with a server-generated UUID.
      const characterId = crypto.randomUUID();
      const bodyType = appearanceBodyType ?? "male";
      const posX = lastPosition ? lastPosition.x : 8;
      const posY = lastPosition ? lastPosition.y : 1;
      const posZ = lastPosition ? lastPosition.z : 8;

      const inserted = await pool.query<CharacterRow>(
        `INSERT INTO characters (
           id, account_token_hash, name, appearance, last_position,
           player_id, nickname_snapshot, body_type, position_x, position_y, position_z,
           realm_id, velocity_y, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         RETURNING id, name, realm_id, appearance, last_position, created_at, updated_at`,
        [
          characterId,
          auth.tokenHash,
          name,
          JSON.stringify(appearance),
          lastPosition ? JSON.stringify(lastPosition) : null,
          auth.playerId ?? null,
          name,
          bodyType,
          posX,
          posY,
          posZ,
          realmId,
        ]
      );

      const profile = formatCharacterProfile(inserted.rows[0]);
      res.status(201).json({
        success: true,
        characterId: profile.id,
        id: profile.id,
        character: profile,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to persist character.",
      });
    }
  });

  // GET /api/characters/:characterId: Retrieves a single owned character profile by ID.
  router.get("/:characterId", async (req: Request, res: Response) => {
    const auth = await authenticateSession(pool, req);
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    const rawCharId = req.params.characterId;
    const characterId = Array.isArray(rawCharId) ? rawCharId[0] : rawCharId;
    if (!characterId) {
      res.status(400).json({ error: "Missing characterId parameter." });
      return;
    }

    try {
      const result = await pool.query<CharacterRow & { account_token_hash: string }>(
        `SELECT id, account_token_hash, name, realm_id, appearance, last_position, created_at, updated_at
         FROM characters
         WHERE id = $1`,
        [characterId]
      );

      if (!result.rowCount || result.rowCount === 0) {
        res.status(404).json({ error: `Character '${characterId}' not found.` });
        return;
      }

      const row = result.rows[0];
      if (row.account_token_hash !== auth.tokenHash) {
        res.status(403).json({ error: "Forbidden: You do not own this character." });
        return;
      }

      res.status(200).json(formatCharacterProfile(row));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to retrieve character.",
      });
    }
  });

  return router;
}
