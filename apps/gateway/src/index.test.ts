import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "./auth";
import { createGatewayApp, type SessionStore } from "./index";

type StoredCharacter = {
  id: string;
  player_id: string | null;
  realm_id: string | null;
  nickname_snapshot: string | null;
  body_type: string | null;
  position_x: number;
  position_y: number;
  position_z: number;
  velocity_y: number;
  account_token_hash: string | null;
  name: string | null;
  appearance: Record<string, unknown>;
  last_position: { x: number; y: number; z: number } | null;
  updated_at: number;
};

describe("Gateway Realm Character & Join Scoping", () => {
  let server: http.Server;
  let baseUrl: string;
  let characters: StoredCharacter[];
  let sessions: Map<string, string>;
  let joinTickets: Map<string, string>;
  let executedQueries: Array<{ sql: string; params: unknown[] }>;

  const playerA = { id: "player-a", nickname: "Alice", token: "token-alice-123" };
  const playerB = { id: "player-b", nickname: "Bob", token: "token-bob-456" };

  beforeAll(async () => {
    characters = [];
    sessions = new Map();
    joinTickets = new Map();
    executedQueries = [];

    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        const normalized = sql.replace(/\s+/g, " ").trim();
        executedQueries.push({ sql: normalized, params });

        if (normalized.startsWith("SELECT nickname FROM players WHERE id = $1")) {
          const found = [playerA, playerB].find((p) => p.id === params[0]);
          return found
            ? { rowCount: 1, rows: [{ nickname: found.nickname }] }
            : { rowCount: 0, rows: [] };
        }

        // Emulate GET /realms/:realmId/character and POST /realms/:realmId/characters lookups
        if (normalized.includes("FROM characters WHERE")) {
          const matchesAccount = (row: StoredCharacter, playerId: unknown, tokenHash: unknown) =>
            row.player_id === playerId ||
            (row.player_id === null && row.account_token_hash === tokenHash);

          let filtered: StoredCharacter[] = [];
          if (normalized.includes("WHERE id = $1 AND realm_id = $2")) {
            const [id, realmId, playerId, tokenHash] = params;
            filtered = characters.filter(
              (c) => c.id === id && c.realm_id === realmId && matchesAccount(c, playerId, tokenHash)
            );
          } else if (normalized.includes("WHERE realm_id = $1")) {
            const [realmId, playerId, tokenHash] = params;
            filtered = characters
              .filter((c) => c.realm_id === realmId && matchesAccount(c, playerId, tokenHash))
              .sort((a, b) => b.updated_at - a.updated_at);
          } else if (normalized.includes("WHERE id = $1")) {
            const [id, playerId, tokenHash] = params;
            filtered = characters.filter(
              (c) => c.id === id && matchesAccount(c, playerId, tokenHash)
            );
          }

          const limited = normalized.includes("LIMIT 1") ? filtered.slice(0, 1) : filtered;
          return { rowCount: limited.length, rows: limited };
        }

        if (normalized.startsWith("INSERT INTO characters")) {
          const [
            id,
            playerId,
            realmId,
            nicknameSnapshot,
            bodyType,
            posX,
            posY,
            posZ,
            velocityY,
            tokenHash,
            name,
            appearanceJson,
            lastPosJson,
          ] = params;
          const row: StoredCharacter = {
            id: id as string,
            player_id: playerId as string,
            realm_id: realmId as string,
            nickname_snapshot: nicknameSnapshot as string,
            body_type: bodyType as string,
            position_x: Number(posX),
            position_y: Number(posY),
            position_z: Number(posZ),
            velocity_y: Number(velocityY),
            account_token_hash: tokenHash as string,
            name: name as string,
            appearance: JSON.parse(appearanceJson as string) as Record<string, unknown>,
            last_position: JSON.parse(lastPosJson as string) as { x: number; y: number; z: number },
            updated_at: Date.now(),
          };
          characters.push(row);
          return { rowCount: 1, rows: [row] };
        }

        if (normalized.startsWith("UPDATE characters")) {
          const [playerId, realmId, nicknameSnapshot, bodyType, appearanceJson, targetId] = params;
          const row = characters.find((c) => c.id === targetId);
          if (!row) {
            return { rowCount: 0, rows: [] };
          }
          row.player_id = row.player_id ?? (playerId as string);
          row.realm_id = row.realm_id ?? (realmId as string);
          row.nickname_snapshot = nicknameSnapshot as string;
          row.body_type = bodyType as string;
          row.name = row.name && row.name.length > 0 ? row.name : (nicknameSnapshot as string);
          row.appearance = JSON.parse(appearanceJson as string) as Record<string, unknown>;
          row.updated_at = Date.now();
          return { rowCount: 1, rows: [row] };
        }

        return { rowCount: 0, rows: [] };
      }),
    } as unknown as Pool;

    const mockRedis: SessionStore = {
      get: vi.fn(async (key: string) => {
        if (key.startsWith("session:")) {
          return sessions.get(key.slice("session:".length)) ?? null;
        }
        if (key.startsWith("join:")) {
          return joinTickets.get(key.slice("join:".length)) ?? null;
        }
        return null;
      }),
      set: vi.fn(async (key: string, value: string) => {
        if (key.startsWith("join:")) {
          joinTickets.set(key.slice("join:".length), value);
        }
        return "OK";
      }),
      ping: vi.fn(async () => "PONG"),
    };

    const app = createGatewayApp({ pool: mockPool, redis: mockRedis });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    characters = [];
    executedQueries = [];
    joinTickets.clear();
    sessions.set(playerA.id, playerA.token);
    sessions.set(playerB.id, playerB.token);
  });

  describe("GET /realms/:realmId/character", () => {
    it("scopes lookup to both account and requested realmId (no cross-realm match)", async () => {
      characters.push({
        id: "char-beta-1",
        player_id: playerA.id,
        realm_id: "beta",
        nickname_snapshot: "Alice",
        body_type: "female",
        position_x: 12,
        position_y: 1,
        position_z: 14,
        velocity_y: 0,
        account_token_hash: hashToken(playerA.token),
        name: "BetaHero",
        appearance: { bodyType: "female" },
        last_position: { x: 12, y: 1, z: 14 },
        updated_at: 100,
      });

      const alphaRes = await fetch(`${baseUrl}/realms/alpha/character`, {
        headers: { "x-player-id": playerA.id, "x-player-token": playerA.token },
      });
      expect(alphaRes.status).toBe(200);
      expect(await alphaRes.json()).toBeNull();

      const betaRes = await fetch(`${baseUrl}/realms/beta/character`, {
        headers: { "x-player-id": playerA.id, "x-player-token": playerA.token },
      });
      expect(betaRes.status).toBe(200);
      const betaChar = (await betaRes.json()) as { id: string; realmId: string; nickname: string };
      expect(betaChar.id).toBe("char-beta-1");
      expect(betaChar.realmId).toBe("beta");
      expect(betaChar.nickname).toBe("BetaHero");
    });

    it("supports deterministic characterId precedence within account+realm", async () => {
      characters.push(
        {
          id: "char-alpha-1",
          player_id: playerA.id,
          realm_id: "alpha",
          nickname_snapshot: "Alice",
          body_type: "male",
          position_x: 8,
          position_y: 1,
          position_z: 8,
          velocity_y: 0,
          account_token_hash: hashToken(playerA.token),
          name: "FirstHero",
          appearance: { bodyType: "male" },
          last_position: null,
          updated_at: 100,
        },
        {
          id: "char-alpha-2",
          player_id: playerA.id,
          realm_id: "alpha",
          nickname_snapshot: "Alice",
          body_type: "female",
          position_x: 20,
          position_y: 2,
          position_z: 22,
          velocity_y: 0,
          account_token_hash: hashToken(playerA.token),
          name: "SecondHero",
          appearance: { bodyType: "female" },
          last_position: null,
          updated_at: 200,
        }
      );

      const res = await fetch(`${baseUrl}/realms/alpha/character?characterId=char-alpha-1`, {
        headers: { "x-player-id": playerA.id, "x-player-token": playerA.token },
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { id: string; nickname: string };
      expect(data.id).toBe("char-alpha-1");
      expect(data.nickname).toBe("FirstHero");
    });
  });

  describe("POST /realms/:realmId/characters", () => {
    it("creates a realm-isolated character instead of matching another realm's hero", async () => {
      characters.push({
        id: "char-alpha-1",
        player_id: playerA.id,
        realm_id: "alpha",
        nickname_snapshot: "Alice",
        body_type: "male",
        position_x: 8,
        position_y: 1,
        position_z: 8,
        velocity_y: 0,
        account_token_hash: hashToken(playerA.token),
        name: "AlphaHero",
        appearance: { bodyType: "male" },
        last_position: null,
        updated_at: 100,
      });

      const res = await fetch(`${baseUrl}/realms/beta/characters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
        body: JSON.stringify({ bodyType: "female" }),
      });

      expect(res.status).toBe(201);
      const created = (await res.json()) as { id: string; realmId: string; bodyType: string };
      expect(created.id).not.toBe("char-alpha-1");
      expect(created.realmId).toBe("beta");
      expect(created.bodyType).toBe("female");
      expect(characters.find((c) => c.id === "char-alpha-1")?.realm_id).toBe("alpha");
    });

    it("rejects explicit characterId belonging to another realm with 409", async () => {
      characters.push({
        id: "char-alpha-only",
        player_id: playerA.id,
        realm_id: "alpha",
        nickname_snapshot: "Alice",
        body_type: "male",
        position_x: 8,
        position_y: 1,
        position_z: 8,
        velocity_y: 0,
        account_token_hash: hashToken(playerA.token),
        name: "AlphaOnly",
        appearance: { bodyType: "male" },
        last_position: null,
        updated_at: 100,
      });

      const res = await fetch(`${baseUrl}/realms/beta/characters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
        body: JSON.stringify({ bodyType: "female", characterId: "char-alpha-only" }),
      });

      expect(res.status).toBe(409);
      expect(characters.find((c) => c.id === "char-alpha-only")?.realm_id).toBe("alpha");
    });

    it("rejects explicit characterId not owned by the account with 404", async () => {
      characters.push({
        id: "char-bob-1",
        player_id: playerB.id,
        realm_id: "alpha",
        nickname_snapshot: "Bob",
        body_type: "male",
        position_x: 8,
        position_y: 1,
        position_z: 8,
        velocity_y: 0,
        account_token_hash: hashToken(playerB.token),
        name: "BobsHero",
        appearance: { bodyType: "male" },
        last_position: null,
        updated_at: 100,
      });

      const res = await fetch(`${baseUrl}/realms/alpha/characters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
        body: JSON.stringify({ bodyType: "female", characterId: "char-bob-1" }),
      });

      expect(res.status).toBe(404);
      expect(characters).toHaveLength(1);
    });
  });

  describe("POST /realms/:realmId/join", () => {
    it("issues a join ticket for an exact characterId in the matching account+realm without mutating realm_id", async () => {
      characters.push(
        {
          id: "char-alpha-1",
          player_id: playerA.id,
          realm_id: "alpha",
          nickname_snapshot: "Alice",
          body_type: "male",
          position_x: 8,
          position_y: 1,
          position_z: 8,
          velocity_y: 0,
          account_token_hash: hashToken(playerA.token),
          name: "HeroOne",
          appearance: { bodyType: "male" },
          last_position: null,
          updated_at: 100,
        },
        {
          id: "char-alpha-2",
          player_id: playerA.id,
          realm_id: "alpha",
          nickname_snapshot: "Alice",
          body_type: "female",
          position_x: 9,
          position_y: 1,
          position_z: 9,
          velocity_y: 0,
          account_token_hash: hashToken(playerA.token),
          name: "HeroTwo",
          appearance: { bodyType: "female" },
          last_position: null,
          updated_at: 200,
        }
      );

      const res = await fetch(`${baseUrl}/realms/alpha/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
        body: JSON.stringify({ characterId: "char-alpha-1" }),
      });

      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        ticket: string;
        characterId: string;
        realm: { id: string };
      };
      expect(data.characterId).toBe("char-alpha-1");
      expect(data.realm.id).toBe("alpha");
      expect(executedQueries.some((q) => q.sql.startsWith("UPDATE characters"))).toBe(false);
    });

    it("rejects joining a realm with a characterId from another realm without reassigning realm_id", async () => {
      characters.push({
        id: "char-alpha-only",
        player_id: playerA.id,
        realm_id: "alpha",
        nickname_snapshot: "Alice",
        body_type: "male",
        position_x: 8,
        position_y: 1,
        position_z: 8,
        velocity_y: 0,
        account_token_hash: hashToken(playerA.token),
        name: "AlphaOnly",
        appearance: { bodyType: "male" },
        last_position: null,
        updated_at: 100,
      });

      const res = await fetch(`${baseUrl}/realms/beta/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
        body: JSON.stringify({ characterId: "char-alpha-only" }),
      });

      expect(res.status).toBe(404);
      expect(characters[0].realm_id).toBe("alpha");
      expect(joinTickets.size).toBe(0);
      expect(executedQueries.some((q) => q.sql.startsWith("UPDATE characters"))).toBe(false);
    });

    it("returns 400 when joining a realm where the account has no character (even if one exists elsewhere)", async () => {
      characters.push({
        id: "char-alpha-only",
        player_id: playerA.id,
        realm_id: "alpha",
        nickname_snapshot: "Alice",
        body_type: "male",
        position_x: 8,
        position_y: 1,
        position_z: 8,
        velocity_y: 0,
        account_token_hash: hashToken(playerA.token),
        name: "AlphaOnly",
        appearance: { bodyType: "male" },
        last_position: null,
        updated_at: 100,
      });

      const res = await fetch(`${baseUrl}/realms/beta/join`, {
        method: "POST",
        headers: {
          "x-player-id": playerA.id,
          "x-player-token": playerA.token,
        },
      });

      expect(res.status).toBe(400);
      expect(characters[0].realm_id).toBe("alpha");
      expect(joinTickets.size).toBe(0);
    });
  });
});
