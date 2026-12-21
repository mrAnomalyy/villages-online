import crypto from "node:crypto";
import {
  sanitizeNickname,
  type GuestAuthResponse,
  type RealmDescriptor,
  type RealmJoinTicket,
} from "@villages/shared";
import {
  JOIN_KEY_PREFIX,
  JOIN_TICKET_TTL_SECONDS,
  MIN_NICKNAME_LENGTH,
  SESSION_KEY_PREFIX,
  SESSION_TTL_SECONDS,
  TICKET_BYTE_LENGTH,
  TOKEN_BYTE_LENGTH,
} from "../config";
import type { CharacterRepository } from "../repositories/character-repository";
import type { PlayerRepository } from "../repositories/player-repository";

export interface SessionStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: "EX", time: number): Promise<unknown>;
  ping(): Promise<unknown>;
}

export interface BearerSession {
  token: string;
  tokenHash: string;
  playerId?: string;
  nickname?: string;
}

export interface RealmSession {
  playerId: string;
  token: string;
  tokenHash: string;
}

export interface IssueJoinTicketInput {
  playerId: string;
  realm: RealmDescriptor;
  characterId: string;
}

export class AuthService {
  private readonly playerRepository: PlayerRepository;
  private readonly characterRepository: CharacterRepository;
  private readonly redis?: SessionStore;

  constructor(
    playerRepository: PlayerRepository,
    characterRepository: CharacterRepository,
    redis?: SessionStore
  ) {
    this.playerRepository = playerRepository;
    this.characterRepository = characterRepository;
    this.redis = redis;
  }

  public hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  public generateToken(): string {
    return crypto.randomBytes(TOKEN_BYTE_LENGTH).toString("hex");
  }

  public makeTicket(): string {
    return crypto.randomBytes(TICKET_BYTE_LENGTH).toString("hex");
  }

  public extractBearerToken(authorizationHeader: string | undefined): string | null {
    if (!authorizationHeader) {
      return null;
    }
    const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return null;
    }
    const token = match[1].trim();
    return token.length > 0 ? token : null;
  }

  public async registerOrResumeGuest(
    nicknameInput: string,
    existingToken?: string
  ): Promise<GuestAuthResponse> {
    const nickname = sanitizeNickname(nicknameInput);
    if (nickname.length < MIN_NICKNAME_LENGTH) {
      throw new Error("Nickname must be at least 3 characters long.");
    }

    const existing = await this.playerRepository.findByNickname(nickname);
    if (!existing) {
      const playerId = crypto.randomUUID();
      const token = this.generateToken();
      await this.playerRepository.create(playerId, nickname, this.hashToken(token));
      return { playerId, nickname, token };
    }

    if (!existingToken) {
      throw new Error("Auth failed: this nickname is already registered on another browser.");
    }
    if (this.hashToken(existingToken) !== existing.token_hash) {
      throw new Error("Auth failed: token mismatch for this nickname.");
    }

    return {
      playerId: existing.id,
      nickname: existing.nickname,
      token: existingToken,
    };
  }

  public async saveSession(playerId: string, token: string): Promise<void> {
    if (!this.redis) {
      throw new Error("Session store is not configured.");
    }
    await this.redis.set(`${SESSION_KEY_PREFIX}${playerId}`, token, "EX", SESSION_TTL_SECONDS);
  }

  public async validateRealmSession(playerId: string, token: string): Promise<boolean> {
    if (!this.redis) {
      return false;
    }
    const sessionToken = await this.redis.get(`${SESSION_KEY_PREFIX}${playerId}`);
    return sessionToken === token;
  }

  public async authenticateBearer(
    authorizationHeader: string | undefined
  ): Promise<BearerSession | null> {
    const token = this.extractBearerToken(authorizationHeader);
    if (!token) {
      return null;
    }
    const tokenHash = this.hashToken(token);

    try {
      const player = await this.playerRepository.findByTokenHash(tokenHash);
      if (player) {
        return { token, tokenHash, playerId: player.id, nickname: player.nickname };
      }
    } catch {
      // Allow fallback lookup by character account_token_hash if players query fails.
    }

    try {
      const charId = await this.characterRepository.findFirstIdByAccountTokenHash(tokenHash);
      if (charId) {
        return { token, tokenHash };
      }
    } catch {
      // Treat lookup failure as unauthenticated.
    }

    return null;
  }

  public async issueJoinTicket(input: IssueJoinTicketInput): Promise<RealmJoinTicket> {
    if (!this.redis) {
      throw new Error("Session store is not configured.");
    }
    const ticket = this.makeTicket();
    await this.redis.set(
      `${JOIN_KEY_PREFIX}${ticket}`,
      JSON.stringify({
        playerId: input.playerId,
        realmId: input.realm.id,
        characterId: input.characterId,
      }),
      "EX",
      JOIN_TICKET_TTL_SECONDS
    );

    return {
      ticket,
      realm: input.realm,
      playerId: input.playerId,
      characterId: input.characterId,
    };
  }
}
