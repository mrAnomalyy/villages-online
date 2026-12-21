import type {
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
  GuestAuthResponse,
  RealmDescriptor,
  RealmJoinTicket,
} from "@villages/shared";
import {
  GatewayApiClient,
  type SaveCharacterCustomizationPayload,
  type SaveCharacterCustomizationResult,
} from "./gateway-api-client";

const defaultClient = new GatewayApiClient();

export { GatewayApiClient };

export function fetchRealms(): Promise<RealmDescriptor[]> {
  return defaultClient.fetchRealms();
}

export function guestAuth(nickname: string, existingToken?: string): Promise<GuestAuthResponse> {
  return defaultClient.guestAuth(nickname, existingToken);
}

export function fetchCharacter(
  realmId: string,
  playerId: string,
  token: string
): Promise<CharacterSummary | null> {
  return defaultClient.fetchCharacter(realmId, { playerId, token });
}

export function createCharacter(
  realmId: string,
  playerId: string,
  token: string,
  ...rest: [bodyType: CharacterBodyType, characterId?: string]
): Promise<CharacterSummary> {
  const [bodyType, characterId] = rest;
  return defaultClient.createCharacter({
    realmId,
    bodyType,
    characterId,
    credentials: { playerId, token },
  });
}

export function requestJoinTicket(
  realmId: string,
  playerId: string,
  token: string,
  characterId?: string
): Promise<RealmJoinTicket> {
  return defaultClient.requestJoinTicket({
    realmId,
    characterId,
    credentials: { playerId, token },
  });
}

export function fetchMyCharacters(token: string): Promise<CharacterProfile[]> {
  return defaultClient.fetchMyCharacters(token);
}

export function saveCharacterCustomization(
  token: string,
  payload: SaveCharacterCustomizationPayload
): Promise<SaveCharacterCustomizationResult> {
  return defaultClient.saveCharacterCustomization(payload, token);
}
