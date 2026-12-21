import { randomUUID } from "node:crypto";
import {
  CHAT_EMOTE_DISTANCE,
  CHAT_SAY_DISTANCE,
  CHAT_YELL_DISTANCE,
  type ClientChatMessage,
  type ServerChatMessage,
  type ServerSocketMessage,
  type Vector3Like,
} from "@villages/shared";
import { SOCKET_OPEN_STATE } from "../constants";
import type { RateLimiter } from "./rate-limiter";

export type SocketLike = {
  send: (data: string) => void;
  readyState?: number;
};

export type ChatParticipant = {
  id: string;
  playerId: string;
  label: string;
  position: Vector3Like;
};

export type ChatRouterContext = {
  sender: ChatParticipant;
  senderSocket: SocketLike;
  players: Map<string, ChatParticipant>;
  sockets: Map<string, SocketLike>;
  rateLimiter?: RateLimiter;
  generateId?: () => string;
  now?: () => number;
};

export type ChatDispatchResult = {
  deliveredCount: number;
  rateLimited?: boolean;
  error?: string;
  serverMessage?: ServerChatMessage;
};

type ProximityChannel = "say" | "yell" | "emote";

interface BaseChatFields {
  type: "chatMessage";
  id: string;
  senderId: string;
  senderNickname: string;
  text: string;
  timestamp: number;
}

const PROXIMITY_DISTANCES: Record<ProximityChannel, number> = {
  say: CHAT_SAY_DISTANCE,
  yell: CHAT_YELL_DISTANCE,
  emote: CHAT_EMOTE_DISTANCE,
};

export function isWithinHorizontalDistance(
  a: Vector3Like,
  b: Vector3Like,
  maxDistance: number
): boolean {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.hypot(dx, dz) <= maxDistance;
}

/**
 * Routes incoming player chat messages across proximity, global LFG, and whisper channels.
 */
export class ChatDispatcher {
  public async dispatch(
    context: ChatRouterContext,
    message: ClientChatMessage
  ): Promise<ChatDispatchResult> {
    const currentTime = context.now ? context.now() : Date.now();
    const rateLimitError = await this.checkRateLimit(context, currentTime);
    if (rateLimitError) {
      return rateLimitError;
    }

    const rawText = message.text?.trim() ?? "";
    if (!rawText) {
      return { deliveredCount: 0, error: "Empty message" };
    }

    const baseMessage = this.createBaseMessage(context, rawText, currentTime);
    return this.routeByChannel(context, baseMessage, message);
  }

  private async checkRateLimit(
    context: ChatRouterContext,
    currentTime: number
  ): Promise<ChatDispatchResult | null> {
    if (!context.rateLimiter) {
      return null;
    }
    const limited = await context.rateLimiter.isRateLimited(context.sender.playerId, currentTime);
    if (!limited) {
      return null;
    }

    this.sendError(context.senderSocket, "You are sending messages too quickly.");
    return { deliveredCount: 0, rateLimited: true, error: "Rate limit exceeded" };
  }

  private createBaseMessage(
    context: ChatRouterContext,
    text: string,
    timestamp: number
  ): BaseChatFields {
    const generateId = context.generateId ?? randomUUID;
    return {
      type: "chatMessage",
      id: generateId(),
      senderId: context.sender.id,
      senderNickname: context.sender.label,
      text,
      timestamp,
    };
  }

  private routeByChannel(
    context: ChatRouterContext,
    baseMessage: BaseChatFields,
    message: ClientChatMessage
  ): ChatDispatchResult {
    if (message.channel === "lfg") {
      return this.broadcastLfg(context, baseMessage);
    }
    if (message.channel === "whisper") {
      return this.sendWhisper(context, baseMessage, message.targetNickname);
    }

    const maxDistance = PROXIMITY_DISTANCES[message.channel];
    return this.broadcastInRange(context, baseMessage, message.channel, maxDistance);
  }

  private broadcastInRange(
    context: ChatRouterContext,
    baseMessage: BaseChatFields,
    channel: ProximityChannel,
    maxDistance: number
  ): ChatDispatchResult {
    const serverMessage: ServerChatMessage = {
      ...baseMessage,
      channel,
      position: context.sender.position,
    };
    const payload = JSON.stringify(serverMessage satisfies ServerSocketMessage);
    const deliveredCount = this.deliverToMatchingPlayers(context, payload, (participant) =>
      isWithinHorizontalDistance(context.sender.position, participant.position, maxDistance)
    );
    return { deliveredCount, serverMessage };
  }

  private broadcastLfg(
    context: ChatRouterContext,
    baseMessage: BaseChatFields
  ): ChatDispatchResult {
    const serverMessage: ServerChatMessage = {
      ...baseMessage,
      channel: "lfg",
    };
    const payload = JSON.stringify(serverMessage satisfies ServerSocketMessage);
    const deliveredCount = this.deliverToMatchingPlayers(context, payload, () => true);
    return { deliveredCount, serverMessage };
  }

  private sendWhisper(
    context: ChatRouterContext,
    baseMessage: BaseChatFields,
    rawTargetNickname?: string
  ): ChatDispatchResult {
    const targetNickname = (rawTargetNickname ?? "").trim();
    const target = this.findTargetParticipant(context.players, targetNickname.toLowerCase());
    if (!target) {
      const errorMessage = `Player ${targetNickname} is not online.`;
      this.sendError(context.senderSocket, errorMessage);
      return { deliveredCount: 0, error: errorMessage };
    }

    const serverMessage: ServerChatMessage = {
      ...baseMessage,
      channel: "whisper",
      targetNickname: target.participant.label,
    };
    const payload = JSON.stringify(serverMessage satisfies ServerSocketMessage);
    let deliveredCount = 0;
    if (this.sendIfOpen(context.sockets.get(target.characterId), payload)) {
      deliveredCount += 1;
    }
    if (
      target.characterId !== context.sender.id &&
      this.sendIfOpen(context.senderSocket, payload)
    ) {
      deliveredCount += 1;
    }
    return { deliveredCount, serverMessage };
  }

  private deliverToMatchingPlayers(
    context: ChatRouterContext,
    payload: string,
    predicate: (participant: ChatParticipant) => boolean
  ): number {
    let count = 0;
    for (const [characterId, participant] of context.players.entries()) {
      if (!predicate(participant)) {
        continue;
      }
      if (this.sendIfOpen(context.sockets.get(characterId), payload)) {
        count += 1;
      }
    }
    return count;
  }

  private findTargetParticipant(
    players: Map<string, ChatParticipant>,
    normalizedTarget: string
  ): { characterId: string; participant: ChatParticipant } | null {
    for (const [characterId, participant] of players.entries()) {
      if (participant.label.trim().toLowerCase() === normalizedTarget) {
        return { characterId, participant };
      }
    }
    return null;
  }

  private sendIfOpen(socket: SocketLike | undefined, payload: string): boolean {
    if (!socket) {
      return false;
    }
    if (socket.readyState !== undefined && socket.readyState !== SOCKET_OPEN_STATE) {
      return false;
    }
    socket.send(payload);
    return true;
  }

  private sendError(socket: SocketLike, message: string): void {
    this.sendIfOpen(
      socket,
      JSON.stringify({
        type: "error",
        message,
      } satisfies ServerSocketMessage)
    );
  }
}
