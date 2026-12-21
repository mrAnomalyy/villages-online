import { sanitizeNickname, type Vector3Like } from "@villages/shared";
import { MAX_CHARACTER_ID_LENGTH, MAX_CHARACTER_NAME_LENGTH } from "../config";
import { getRealmById } from "../realms";
import { HttpError } from "./http-error";

export interface ValidatedSaveInput {
  requestedId: string | null;
  name: string;
  appearance: Record<string, unknown>;
  appearanceBodyType: string | null;
  lastPosition: Vector3Like | null;
  realmId: string | null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseBodyObject(rawBody: unknown): Record<string, unknown> {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new HttpError(400, "Invalid payload: request body must be an object.");
  }
  return rawBody as Record<string, unknown>;
}

function parseCharacterName(body: Record<string, unknown>): string {
  const rawName = body.name ?? body.nickname;
  if (typeof rawName !== "string" || rawName.trim().length === 0) {
    throw new HttpError(400, "Character name or nickname is required.");
  }
  const name = sanitizeNickname(rawName);
  if (name.length < 1 || name.length > MAX_CHARACTER_NAME_LENGTH) {
    throw new HttpError(
      400,
      `Character name must be between 1 and ${MAX_CHARACTER_NAME_LENGTH} characters.`
    );
  }
  return name;
}

function parseAppearance(rawAppearance: unknown): Record<string, unknown> {
  if (typeof rawAppearance !== "object" || rawAppearance === null || Array.isArray(rawAppearance)) {
    throw new HttpError(400, "appearance must be an object.");
  }
  return rawAppearance as Record<string, unknown>;
}

function parseLastPosition(raw: unknown): Vector3Like | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "lastPosition must be an object or null.");
  }
  const { x, y, z } = raw as Record<string, unknown>;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z)) {
    throw new HttpError(400, "lastPosition coordinates (x, y, z) must be finite numbers.");
  }
  return { x, y, z };
}

function parseOptionalId(rawId: unknown): string | null {
  if (rawId === undefined) {
    return null;
  }
  const requestedId = typeof rawId === "string" ? rawId.trim() : "";
  if (!requestedId) {
    throw new HttpError(400, "id, if provided, must be a non-empty string.");
  }
  if (requestedId.length > MAX_CHARACTER_ID_LENGTH) {
    throw new HttpError(400, `id exceeds maximum length of ${MAX_CHARACTER_ID_LENGTH} characters.`);
  }
  return requestedId;
}

function parseOptionalRealmId(rawRealmId: unknown): string | null {
  if (rawRealmId === undefined || rawRealmId === null) {
    return null;
  }
  if (typeof rawRealmId !== "string" || rawRealmId.trim().length === 0) {
    throw new HttpError(400, "realmId, if provided, must be a non-empty string.");
  }
  const realmId = rawRealmId.trim();
  if (!getRealmById(realmId)) {
    throw new HttpError(400, `Unknown realm '${realmId}'.`);
  }
  return realmId;
}

export function validateSaveCharacterInput(rawBody: unknown): ValidatedSaveInput {
  const body = parseBodyObject(rawBody);
  const name = parseCharacterName(body);
  const appearance = parseAppearance(body.appearance ?? {});
  const lastPosition = parseLastPosition(body.lastPosition ?? body.last_position);
  const requestedId = parseOptionalId(body.id);
  const realmId = parseOptionalRealmId(body.realmId);
  const appearanceBodyType =
    "bodyType" in appearance && typeof appearance.bodyType === "string"
      ? appearance.bodyType
      : null;

  return {
    requestedId,
    name,
    appearance,
    appearanceBodyType,
    lastPosition,
    realmId,
  };
}
