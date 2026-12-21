import type { Pool } from "pg";
import type { GuestAuthResponse } from "@villages/shared";
import { CharacterRepository } from "./repositories/character-repository";
import { PlayerRepository } from "./repositories/player-repository";
import { AuthService } from "./services/auth-service";

const standaloneAuth = new AuthService(
  new PlayerRepository(null as unknown as Pool),
  new CharacterRepository(null as unknown as Pool)
);

export function hashToken(token: string): string {
  return standaloneAuth.hashToken(token);
}

export function generateToken(): string {
  return standaloneAuth.generateToken();
}

export function makeTicket(): string {
  return standaloneAuth.makeTicket();
}

export async function registerOrResumeGuest(
  pool: Pool,
  nicknameInput: string,
  existingToken?: string
): Promise<GuestAuthResponse> {
  const authService = new AuthService(new PlayerRepository(pool), new CharacterRepository(pool));
  return authService.registerOrResumeGuest(nicknameInput, existingToken);
}
