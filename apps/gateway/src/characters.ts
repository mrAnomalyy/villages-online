import type express from "express";
import type { Pool } from "pg";
import type { CharacterAppearance, CharacterProfile } from "@villages/shared";
import { AuthMiddleware } from "./middleware/auth-middleware";
import { CharacterRepository } from "./repositories/character-repository";
import { PlayerRepository } from "./repositories/player-repository";
import { CharactersRouter } from "./routes/characters-router";
import { AuthService, type BearerSession } from "./services/auth-service";
import { CharacterService } from "./services/character-service";

export type { CharacterProfile, CharacterAppearance };

export function extractBearerToken(req: express.Request): string | null {
  const authService = new AuthService(
    new PlayerRepository(null as unknown as Pool),
    new CharacterRepository(null as unknown as Pool)
  );
  const header = req.header("authorization") || req.header("Authorization");
  return authService.extractBearerToken(header);
}

/**
 * Authenticates a Bearer token against the players table first, falling back
 * to existing character ownership hashes when a player row is absent.
 */
export async function authenticateSession(
  pool: Pool,
  req: express.Request
): Promise<BearerSession | null> {
  const authService = new AuthService(new PlayerRepository(pool), new CharacterRepository(pool));
  const header = req.header("authorization") || req.header("Authorization");
  return authService.authenticateBearer(header);
}

export function createCharactersRouter(pool: Pool): express.Router {
  const playerRepository = new PlayerRepository(pool);
  const characterRepository = new CharacterRepository(pool);
  const authService = new AuthService(playerRepository, characterRepository);
  const characterService = new CharacterService(characterRepository, playerRepository);
  const authMiddleware = new AuthMiddleware(authService);
  return new CharactersRouter(characterService, authMiddleware).build();
}
