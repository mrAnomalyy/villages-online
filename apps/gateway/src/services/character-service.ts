import crypto from "node:crypto";
import type { CharacterBodyType, CharacterProfile, CharacterSummary } from "@villages/shared";
import { DEFAULT_BODY_TYPE, DEFAULT_SPAWN } from "../config";
import type { CharacterRealmRow, CharacterRepository } from "../repositories/character-repository";
import type { PlayerRepository } from "../repositories/player-repository";
import { validateSaveCharacterInput, type ValidatedSaveInput } from "../utils/character-validator";
import { HttpError } from "../utils/http-error";
import { parseJsonObject } from "../utils/json-parser";
import type { BearerSession } from "./auth-service";

export interface UpsertRealmCharacterInput {
  realmId: string;
  playerId: string;
  tokenHash: string;
  bodyType: CharacterBodyType;
  characterId?: string;
}

export interface RealmCharacterLookupInput {
  realmId: string;
  playerId: string;
  tokenHash: string;
  requestedCharId?: string;
}

export class CharacterService {
  private readonly characterRepository: CharacterRepository;
  private readonly playerRepository: PlayerRepository;

  constructor(characterRepository: CharacterRepository, playerRepository: PlayerRepository) {
    this.characterRepository = characterRepository;
    this.playerRepository = playerRepository;
  }

  public async listByAccountTokenHash(tokenHash: string): Promise<CharacterProfile[]> {
    const rows = await this.characterRepository.findAllByAccountTokenHash(tokenHash);
    return rows.map((row) => this.characterRepository.toProfile(row));
  }

  public async getOwnedCharacter(
    characterId: string,
    tokenHash: string
  ): Promise<CharacterProfile> {
    const row = await this.characterRepository.findById(characterId);
    if (!row) {
      throw new HttpError(404, `Character '${characterId}' not found.`);
    }
    if (row.account_token_hash !== tokenHash) {
      throw new HttpError(403, "Forbidden: You do not own this character.");
    }
    return this.characterRepository.toProfile(row);
  }

  public async saveCharacter(
    auth: BearerSession,
    rawBody: unknown
  ): Promise<{ created: boolean; profile: CharacterProfile }> {
    const input = validateSaveCharacterInput(rawBody);
    if (input.requestedId) {
      const profile = await this.updateExistingProfile(auth, input, input.requestedId);
      return { created: false, profile };
    }
    const profile = await this.createNewProfile(auth, input);
    return { created: true, profile };
  }

  public async getRealmCharacter(
    input: RealmCharacterLookupInput
  ): Promise<CharacterSummary | null> {
    const scope = { playerId: input.playerId, tokenHash: input.tokenHash, realmId: input.realmId };
    const row = input.requestedCharId
      ? await this.characterRepository.findById(input.requestedCharId, scope)
      : await this.characterRepository.findLatestInRealm(scope);

    if (!row) {
      return null;
    }
    return this.characterRepository.toRealmSummary(row, input.playerId, input.realmId);
  }

  public async upsertRealmCharacter(input: UpsertRealmCharacterInput): Promise<CharacterSummary> {
    const playerNickname = await this.playerRepository.findNicknameById(input.playerId);
    if (playerNickname === null) {
      throw new HttpError(404, "Player not found.");
    }

    const existingRow = await this.resolveRealmTargetRow(input);
    if (!existingRow) {
      const characterId = crypto.randomUUID();
      await this.characterRepository.createRealmCharacter({
        id: characterId,
        playerId: input.playerId,
        realmId: input.realmId,
        nickname: playerNickname,
        bodyType: input.bodyType,
        tokenHash: input.tokenHash,
      });
      return {
        id: characterId,
        playerId: input.playerId,
        realmId: input.realmId,
        nickname: playerNickname,
        bodyType: input.bodyType,
        position: { ...DEFAULT_SPAWN },
      };
    }

    const existingAppearance = parseJsonObject<Record<string, unknown>>(existingRow.appearance, {});
    const resolvedNickname = existingRow.name ?? existingRow.nickname_snapshot ?? playerNickname;
    await this.characterRepository.updateRealmCharacter({
      id: existingRow.id,
      playerId: input.playerId,
      realmId: input.realmId,
      nickname: resolvedNickname,
      bodyType: input.bodyType,
      appearance: { ...existingAppearance, bodyType: input.bodyType },
    });

    return {
      id: existingRow.id,
      playerId: input.playerId,
      realmId: input.realmId,
      nickname: resolvedNickname,
      bodyType: input.bodyType,
      position: this.characterRepository.resolvePosition(existingRow),
    };
  }

  public async resolveJoinCharacterId(input: RealmCharacterLookupInput): Promise<string> {
    const scope = { playerId: input.playerId, tokenHash: input.tokenHash, realmId: input.realmId };
    const row = input.requestedCharId
      ? await this.characterRepository.findById(input.requestedCharId, scope)
      : await this.characterRepository.findLatestInRealm(scope);

    if (!row) {
      if (input.requestedCharId) {
        throw new HttpError(404, "Character not found in this realm.");
      }
      throw new HttpError(400, "Character not created yet.");
    }
    return row.id;
  }

  private async resolveRealmTargetRow(
    input: UpsertRealmCharacterInput
  ): Promise<CharacterRealmRow | null> {
    if (!input.characterId) {
      return this.characterRepository.findLatestInRealm({
        realmId: input.realmId,
        playerId: input.playerId,
        tokenHash: input.tokenHash,
      });
    }

    const candidate = await this.characterRepository.findById(input.characterId, {
      playerId: input.playerId,
      tokenHash: input.tokenHash,
    });
    if (!candidate) {
      throw new HttpError(404, "Character not found for this account.");
    }
    if (candidate.realm_id !== null && candidate.realm_id !== input.realmId) {
      throw new HttpError(409, "Character belongs to another realm.");
    }
    return candidate;
  }

  private async updateExistingProfile(
    auth: BearerSession,
    input: ValidatedSaveInput,
    requestedId: string
  ): Promise<CharacterProfile> {
    const existing = await this.characterRepository.findById(requestedId);
    if (!existing) {
      throw new HttpError(404, `Character '${requestedId}' not found.`);
    }
    if (existing.account_token_hash !== auth.tokenHash) {
      throw new HttpError(403, "Forbidden: You do not own this character.");
    }
    if (input.realmId && existing.realm_id && existing.realm_id !== input.realmId) {
      throw new HttpError(409, "Conflict: Character belongs to a different realm.");
    }

    const updated = await this.characterRepository.updateProfile({
      id: requestedId,
      tokenHash: auth.tokenHash,
      playerId: auth.playerId ?? null,
      realmId: input.realmId,
      name: input.name,
      appearance: input.appearance,
      bodyType: input.appearanceBodyType,
      lastPosition: input.lastPosition,
    });
    return this.characterRepository.toProfile(updated);
  }

  private async createNewProfile(
    auth: BearerSession,
    input: ValidatedSaveInput
  ): Promise<CharacterProfile> {
    const inserted = await this.characterRepository.createProfile({
      id: crypto.randomUUID(),
      tokenHash: auth.tokenHash,
      playerId: auth.playerId ?? null,
      realmId: input.realmId,
      name: input.name,
      appearance: input.appearance,
      bodyType: input.appearanceBodyType ?? DEFAULT_BODY_TYPE,
      lastPosition: input.lastPosition,
    });
    return this.characterRepository.toProfile(inserted);
  }
}
