import type { ClientSocketMessage } from "@villages/shared";

export interface JoinTicketPayload {
  playerId: string;
  realmId: string;
  characterId: string;
}

const VALID_CLIENT_MESSAGE_TYPES = new Set<string>([
  "hello",
  "move",
  "jump",
  "subscribeChunks",
  "chat",
]);

export function parseClientMessage(raw: unknown): ClientSocketMessage | null {
  try {
    const parsed: unknown = JSON.parse(String(raw));
    if (!parsed || typeof parsed !== "object" || !("type" in parsed)) {
      return null;
    }
    const messageType = (parsed as { type?: unknown }).type;
    if (typeof messageType !== "string" || !VALID_CLIENT_MESSAGE_TYPES.has(messageType)) {
      return null;
    }
    return parsed as ClientSocketMessage;
  } catch {
    return null;
  }
}

export function parseJoinTicket(raw: string): JoinTicketPayload | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const ticket = parsed as Partial<JoinTicketPayload>;
    if (
      typeof ticket.playerId !== "string" ||
      typeof ticket.realmId !== "string" ||
      typeof ticket.characterId !== "string"
    ) {
      return null;
    }
    return {
      playerId: ticket.playerId,
      realmId: ticket.realmId,
      characterId: ticket.characterId,
    };
  } catch {
    return null;
  }
}
