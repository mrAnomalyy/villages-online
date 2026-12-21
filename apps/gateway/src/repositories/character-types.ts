import type { CharacterBodyType, Vector3Like } from "@villages/shared";

export interface CharacterProfileRow {
  id: string;
  account_token_hash?: string | null;
  name: string;
  realm_id?: string | null;
  appearance: unknown;
  last_position: unknown;
  position_x?: number | string | null;
  position_y?: number | string | null;
  position_z?: number | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface CharacterRealmRow {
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
}

export interface RealmAccountScope {
  playerId: string;
  tokenHash: string;
  realmId?: string;
}

export interface RealmScope {
  playerId: string;
  tokenHash: string;
  realmId: string;
}

export interface SaveProfileInput {
  id: string;
  tokenHash: string;
  playerId: string | null;
  realmId: string | null;
  name: string;
  appearance: Record<string, unknown>;
  bodyType: string | null;
  lastPosition: Vector3Like | null;
}

export interface CreateRealmCharacterInput {
  id: string;
  playerId: string;
  realmId: string;
  nickname: string;
  bodyType: CharacterBodyType;
  tokenHash: string;
}

export interface UpdateRealmCharacterInput {
  id: string;
  playerId: string;
  realmId: string;
  nickname: string;
  bodyType: CharacterBodyType;
  appearance: Record<string, unknown>;
}

export type PositionSourceRow = Pick<
  CharacterRealmRow,
  "position_x" | "position_y" | "position_z" | "last_position"
>;
