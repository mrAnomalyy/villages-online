import type { Vector3Like } from "./world";

export type RealmDescriptor = {
  id: string;
  name: string;
  httpUrl: string;
  wsUrl: string;
};

export type GuestAuthRequest = {
  nickname: string;
  existingToken?: string;
};

export type GuestAuthResponse = {
  playerId: string;
  nickname: string;
  token: string;
};

export type CharacterBodyType = "male" | "female";

export type CharacterAppearance = {
  bodyType?: CharacterBodyType;
  skinTone?: string;
  armorTint?: string;
  [key: string]: unknown;
};

export type CharacterProfile = {
  id: string;
  name: string;
  realmId?: string | null;
  realm_id?: string | null;
  appearance: CharacterAppearance;
  last_position: Vector3Like | null;
  lastPosition?: Vector3Like | null;
  created_at: string | Date;
  updated_at: string | Date;
};

export type CharacterSummary = {
  id: string;
  playerId: string;
  realmId: string;
  nickname: string;
  bodyType: CharacterBodyType;
  position: Vector3Like;
};

export type CreateCharacterRequest = {
  bodyType: CharacterBodyType;
  characterId?: string;
};

export type RealmJoinTicket = {
  ticket: string;
  realm: RealmDescriptor;
  playerId: string;
  characterId: string;
};

export function sanitizeNickname(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}
