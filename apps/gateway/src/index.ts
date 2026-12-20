import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import Redis from "ioredis";
import type { Pool } from "pg";
import { z } from "zod";
import type {
  CharacterBodyType,
  CreateCharacterRequest,
  GuestAuthRequest,
  GuestAuthResponse,
  RealmJoinTicket,
  Vector3Like,
} from "@villages/shared";
import { makeTicket, hashToken, registerOrResumeGuest } from "./auth";
import { createCharactersRouter } from "./characters";
import { ensureRealmRows, pool as defaultPool } from "./db";
import { createMapsRouter } from "./maps";
import { getRealmById, realms } from "./realms";

const port = Number(process.env.PORT ?? 4000);
const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;
const JOIN_TICKET_TTL_SECONDS = 60;

export type SessionStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: "EX", time: number): Promise<unknown>;
  ping(): Promise<unknown>;
};

type GatewayDeps = {
  pool: Pool;
  redis: SessionStore;
};

type CharacterRealmRow = {
  id: string;
  player_id: string | null;
  realm_id: string | null;
  nickname_snapshot: string | null;
  body_type: string | null;
  position_x: number | string | null;
  position_y: number | string | null;
  position_z: number | string | null;
  velocity_y?: number | string | null;
  name: string | null;
  appearance: unknown;
  last_position: unknown;
};

const authSchema = z.object({
  nickname: z.string().min(3),
  existingToken: z.string().optional(),
});

const createCharacterSchema = z.object({
  bodyType: z.enum(["male", "female"]),
  characterId: z.string().trim().min(1).optional(),
});

const joinRealmSchema = z.object({
  characterId: z.string().trim().min(1).optional(),
});

function getAuthHeaders(req: express.Request): { playerId: string; token: string } | null {
  const playerId = req.header("x-player-id");
  const token = req.header("x-player-token");

  if (!playerId || !token) {
    return null;
  }

  return { playerId, token };
}

function parseJsonObject<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) {
    return fallback;
  }
  if (typeof raw === "string") {
    return JSON.parse(raw) as T;
  }
  return raw as T;
}

function pickFiniteCoord(primary: unknown, secondary: unknown, fallback: number): number {
  if (primary !== null && primary !== undefined) {
    const n = Number(primary);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  if (secondary !== null && secondary !== undefined) {
    const n = Number(secondary);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  return fallback;
}

function resolveCharacterPosition(row: {
  position_x: number | string | null;
  position_y: number | string | null;
  position_z: number | string | null;
  last_position: unknown;
}): Vector3Like {
  const lastPosition = parseJsonObject<Partial<Vector3Like> | null>(row.last_position, null);
  return {
    x: pickFiniteCoord(row.position_x, lastPosition?.x, 8),
    y: pickFiniteCoord(row.position_y, lastPosition?.y, 1),
    z: pickFiniteCoord(row.position_z, lastPosition?.z, 8),
  };
}

/**
 * Builds the Gateway Express application with injectable PostgreSQL pool and Redis
 * session store so route handlers can be unit-tested without live infrastructure.
 */
export function createGatewayApp({ pool, redis }: GatewayDeps): express.Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Return structured JSON on malformed request bodies instead of Express's HTML error page.
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (
        err instanceof SyntaxError ||
        (typeof err === "object" &&
          err !== null &&
          "status" in err &&
          (err as { status: unknown }).status === 400)
      ) {
        res.status(400).json({ error: "Malformed or invalid JSON payload." });
        return;
      }
      next(err);
    }
  );

  app.use("/api/maps", createMapsRouter(pool));
  app.use("/api/characters", createCharactersRouter(pool));

  async function validateSession(playerId: string, token: string): Promise<boolean> {
    const sessionToken = await redis.get(`session:${playerId}`);
    return sessionToken === token;
  }

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/ready", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      await redis.ping();
      res.json({ ok: true });
    } catch (error) {
      res.status(503).json({
        ok: false,
        error: error instanceof Error ? error.message : "Unknown readiness error",
      });
    }
  });

  app.get("/realms", (_req, res) => {
    res.json(realms);
  });

  app.post("/auth/guest", async (req, res) => {
    const parsed = authSchema.safeParse(req.body satisfies GuestAuthRequest);
    if (!parsed.success) {
      res.status(400).json({ message: parsed.error.flatten() });
      return;
    }

    try {
      const guest = await registerOrResumeGuest(
        pool,
        parsed.data.nickname,
        parsed.data.existingToken
      );
      await redis.set(`session:${guest.playerId}`, guest.token, "EX", SESSION_TTL_SECONDS);
      const payload: GuestAuthResponse = guest;
      res.json(payload);
    } catch (error) {
      res.status(401).json({
        message: error instanceof Error ? error.message : "Unable to register guest",
      });
    }
  });

  // GET /realms/:realmId/character: Returns the active character scoped strictly to account + realm.
  app.get("/realms/:realmId/character", async (req, res) => {
    const realmId = req.params.realmId;
    if (!getRealmById(realmId)) {
      res.status(404).json({ message: "Realm not found." });
      return;
    }

    const auth = getAuthHeaders(req);
    if (!auth) {
      res.status(401).json({ message: "Missing auth headers." });
      return;
    }

    if (!(await validateSession(auth.playerId, auth.token))) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const requestedCharId =
      typeof req.query.characterId === "string" && req.query.characterId.trim().length > 0
        ? req.query.characterId.trim()
        : undefined;

    const tokenHash = hashToken(auth.token);
    // Scope lookup to both realm_id and the authenticated account (preferring player_id when set).
    const result = requestedCharId
      ? await pool.query<CharacterRealmRow>(
          `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, velocity_y, name, appearance, last_position
           FROM characters
           WHERE id = $1
             AND realm_id = $2
             AND (player_id = $3 OR (player_id IS NULL AND account_token_hash = $4))
           LIMIT 1`,
          [requestedCharId, realmId, auth.playerId, tokenHash]
        )
      : await pool.query<CharacterRealmRow>(
          `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, velocity_y, name, appearance, last_position
           FROM characters
           WHERE realm_id = $1
             AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
           ORDER BY updated_at DESC, created_at DESC
           LIMIT 1`,
          [realmId, auth.playerId, tokenHash]
        );

    if (result.rowCount === 0) {
      res.json(null);
      return;
    }

    const row = result.rows[0];
    const appearance = parseJsonObject<{ bodyType?: CharacterBodyType }>(row.appearance, {});

    res.json({
      id: row.id,
      playerId: auth.playerId,
      realmId: row.realm_id ?? realmId,
      nickname: row.name ?? row.nickname_snapshot,
      bodyType: appearance.bodyType ?? row.body_type ?? "male",
      position: resolveCharacterPosition(row),
    });
  });

  // POST /realms/:realmId/characters: Creates or updates a realm-scoped character for the player.
  app.post("/realms/:realmId/characters", async (req, res) => {
    const realmId = req.params.realmId;
    if (!getRealmById(realmId)) {
      res.status(404).json({ message: "Realm not found." });
      return;
    }

    const auth = getAuthHeaders(req);
    if (!auth) {
      res.status(401).json({ message: "Missing auth headers." });
      return;
    }

    if (!(await validateSession(auth.playerId, auth.token))) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const parsed = createCharacterSchema.safeParse(req.body satisfies CreateCharacterRequest);
    if (!parsed.success) {
      res.status(400).json({ message: parsed.error.flatten() });
      return;
    }

    const player = await pool.query<{ nickname: string }>(
      "SELECT nickname FROM players WHERE id = $1",
      [auth.playerId]
    );
    if (player.rowCount === 0) {
      res.status(404).json({ message: "Player not found." });
      return;
    }

    const tokenHash = hashToken(auth.token);
    const targetId = parsed.data.characterId;
    let existingRow: CharacterRealmRow | undefined;

    if (targetId) {
      // Explicit characterId must match the authenticated account and must not belong to another realm.
      const existing = await pool.query<CharacterRealmRow>(
        `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, name, appearance, last_position
         FROM characters
         WHERE id = $1
           AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
         LIMIT 1`,
        [targetId, auth.playerId, tokenHash]
      );

      if (existing.rowCount === 0) {
        res.status(404).json({ message: "Character not found for this account." });
        return;
      }

      const candidate = existing.rows[0];
      if (candidate.realm_id !== null && candidate.realm_id !== realmId) {
        res.status(409).json({ message: "Character belongs to another realm." });
        return;
      }
      existingRow = candidate;
    } else {
      // Without an explicit characterId, resolve only within the authenticated account + requested realm.
      const existing = await pool.query<CharacterRealmRow>(
        `SELECT id, player_id, realm_id, nickname_snapshot, body_type, position_x, position_y, position_z, name, appearance, last_position
         FROM characters
         WHERE realm_id = $1
           AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
         ORDER BY updated_at DESC, created_at DESC
         LIMIT 1`,
        [realmId, auth.playerId, tokenHash]
      );
      existingRow = existing.rows[0];
    }

    if (!existingRow) {
      const characterId = crypto.randomUUID();
      const nickname = player.rows[0].nickname;

      await pool.query(
        `INSERT INTO characters (
           id, player_id, realm_id, nickname_snapshot, body_type,
           position_x, position_y, position_z, velocity_y,
           account_token_hash, name, appearance, last_position,
           created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          characterId,
          auth.playerId,
          realmId,
          nickname,
          parsed.data.bodyType,
          8,
          1,
          8,
          0,
          tokenHash,
          nickname,
          JSON.stringify({ bodyType: parsed.data.bodyType }),
          JSON.stringify({ x: 8, y: 1, z: 8 }),
        ]
      );

      res.status(201).json({
        id: characterId,
        playerId: auth.playerId,
        realmId,
        nickname,
        bodyType: parsed.data.bodyType,
        position: { x: 8, y: 1, z: 8 },
      });
      return;
    }

    const existingAppearance = parseJsonObject<Record<string, unknown>>(existingRow.appearance, {});
    const mergedAppearance = {
      ...existingAppearance,
      bodyType: parsed.data.bodyType,
    };
    const resolvedNickname =
      existingRow.name ?? existingRow.nickname_snapshot ?? player.rows[0].nickname;

    await pool.query(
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
        auth.playerId,
        realmId,
        resolvedNickname,
        parsed.data.bodyType,
        JSON.stringify(mergedAppearance),
        existingRow.id,
      ]
    );

    res.status(201).json({
      id: existingRow.id,
      playerId: auth.playerId,
      realmId,
      nickname: resolvedNickname,
      bodyType: parsed.data.bodyType,
      position: resolveCharacterPosition(existingRow),
    });
  });

  // POST /realms/:realmId/join: Issues a short-lived Redis join ticket for an account+realm character.
  app.post("/realms/:realmId/join", async (req, res) => {
    const realmId = req.params.realmId;
    const auth = getAuthHeaders(req);
    if (!auth) {
      res.status(401).json({ message: "Missing auth headers." });
      return;
    }

    const realm = getRealmById(realmId);
    if (!realm) {
      res.status(404).json({ message: "Realm not found." });
      return;
    }

    if (!(await validateSession(auth.playerId, auth.token))) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const parsedBody = joinRealmSchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      res.status(400).json({ message: parsedBody.error.flatten() });
      return;
    }

    const tokenHash = hashToken(auth.token);
    const requestedCharId = parsedBody.data.characterId;

    // Require realm_id match (and exact id match when characterId is supplied) without mutating realm_id.
    const character = requestedCharId
      ? await pool.query<{ id: string }>(
          `SELECT id
           FROM characters
           WHERE id = $1
             AND realm_id = $2
             AND (player_id = $3 OR (player_id IS NULL AND account_token_hash = $4))
           LIMIT 1`,
          [requestedCharId, realmId, auth.playerId, tokenHash]
        )
      : await pool.query<{ id: string }>(
          `SELECT id
           FROM characters
           WHERE realm_id = $1
             AND (player_id = $2 OR (player_id IS NULL AND account_token_hash = $3))
           ORDER BY updated_at DESC, created_at DESC
           LIMIT 1`,
          [realmId, auth.playerId, tokenHash]
        );

    if (character.rowCount === 0) {
      if (requestedCharId) {
        res.status(404).json({ message: "Character not found in this realm." });
      } else {
        res.status(400).json({ message: "Character not created yet." });
      }
      return;
    }

    const characterId = character.rows[0].id;
    const ticket = makeTicket();
    await redis.set(
      `join:${ticket}`,
      JSON.stringify({
        playerId: auth.playerId,
        realmId,
        characterId,
      }),
      "EX",
      JOIN_TICKET_TTL_SECONDS
    );

    const response: RealmJoinTicket = {
      ticket,
      realm,
      playerId: auth.playerId,
      characterId,
    };
    res.json(response);
  });

  return app;
}

const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

const defaultRedis = new Redis(redisUrl, {
  maxRetriesPerRequest: 1,
  lazyConnect: isTestEnv,
});

const app = createGatewayApp({ pool: defaultPool, redis: defaultRedis });

export async function start(): Promise<void> {
  await ensureRealmRows(realms);
  app.listen(port, () => {
    console.log(`[gateway] listening on ${port}`);
  });
}

if (!isTestEnv) {
  start().catch((error) => {
    console.error("[gateway] failed to boot", error);
    process.exit(1);
  });
}

export { app };
