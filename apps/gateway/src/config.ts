import type { CharacterBodyType, Vector3Like } from "@villages/shared";

export const DEFAULT_PORT = 4000;
export const DEFAULT_REDIS_URL = "redis://127.0.0.1:6379";
export const DEFAULT_DATABASE_URL = "postgresql://villages:villages@127.0.0.1:5432/villages";
export const DEFAULT_MAP_ID = "starter-valley";

export const DEFAULT_SPAWN: Readonly<Vector3Like> = { x: 8, y: 1, z: 8 };
export const DEFAULT_VELOCITY_Y = 0;
export const DEFAULT_BODY_TYPE: CharacterBodyType = "male";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;
export const JOIN_TICKET_TTL_SECONDS = 60;
export const SESSION_KEY_PREFIX = "session:";
export const JOIN_KEY_PREFIX = "join:";

export const MIN_NICKNAME_LENGTH = 3;
export const MAX_CHARACTER_NAME_LENGTH = 64;
export const MAX_CHARACTER_ID_LENGTH = 64;
export const MAX_MAP_ID_LENGTH = 64;
export const MAX_MAP_NAME_LENGTH = 128;
export const MAX_MAP_OWNER_ID_LENGTH = 64;

export const TOKEN_BYTE_LENGTH = 24;
export const TICKET_BYTE_LENGTH = 18;
