import type Redis from "ioredis";
import { WebSocket } from "ws";
import type {
  ClientChatMessage,
  ClientMovementInput,
  ClientSocketMessage,
  InitialWorldPayload,
  ServerSocketMessage,
} from "@villages/shared";
import { getChunksAroundPosition, getNeighborChunks } from "@villages/world";
import type { ChatDispatcher } from "../chat/chat-dispatcher";
import type { RateLimiter } from "../chat/rate-limiter";
import type { PlayerActor } from "../entities/player-actor";
import type { RealmCharacterRepository } from "../repositories/realm-character-repository";
import type { WorldSimulation } from "../simulation/world-simulation";
import {
  parseClientMessage,
  parseJoinTicket,
  type JoinTicketPayload,
} from "./socket-message-parser";

export interface RealmSocketHandlerDeps {
  realmId: string;
  simulation: WorldSimulation;
  characterRepository: RealmCharacterRepository;
  redis: Pick<Redis, "get" | "del">;
  chatDispatcher: ChatDispatcher;
  rateLimiter: RateLimiter;
}

interface SocketSession {
  characterId: string | null;
}

type MessageHandler<T extends ClientSocketMessage["type"]> = (
  socket: WebSocket,
  session: SocketSession,
  message: Extract<ClientSocketMessage, { type: T }>
) => Promise<void> | void;

type MessageHandlerMap = {
  [K in ClientSocketMessage["type"]]: MessageHandler<K>;
};

/**
 * Manages authenticated WebSocket player sessions, message routing, and AoI broadcasts.
 */
export class RealmSocketHandler {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly socketSubscribedEntities = new Map<string, Set<string>>();
  private readonly messageHandlers: MessageHandlerMap = {
    hello: (socket, session, message) => this.handleHello(socket, session, message),
    move: (_socket, session, message) => this.handleMove(session, message),
    jump: (_socket, session) => this.handleJump(session),
    subscribeChunks: (socket, session, message) =>
      this.handleSubscribeChunks(socket, session, message),
    chat: (socket, session, message) => this.handleChat(socket, session, message),
  };

  constructor(private readonly deps: RealmSocketHandlerDeps) {}

  public handleConnection(socket: WebSocket): void {
    const session: SocketSession = { characterId: null };

    socket.on("message", async (raw) => {
      await this.handleRawMessage(socket, session, raw);
    });

    socket.on("close", async () => {
      await this.handleClose(session);
    });
  }

  public broadcastSnapshots(): void {
    const snapshotIndex = this.deps.simulation.buildSnapshotIndex();

    for (const [characterId, socket] of this.sockets.entries()) {
      if (socket.readyState !== WebSocket.OPEN) {
        continue;
      }
      const visible = this.deps.simulation.getVisibleSnapshotsFor(characterId, snapshotIndex);
      if (!visible) {
        continue;
      }

      const prevSubscribed = this.socketSubscribedEntities.get(characterId) ?? new Set<string>();
      this.sendDespawns(socket, prevSubscribed, visible.inRangeEntityIds);
      this.sendJson(socket, {
        type: "snapshot",
        self: visible.self,
        entities: visible.entities,
      });
      this.socketSubscribedEntities.set(characterId, visible.inRangeEntityIds);
    }
  }

  public notifyMapReload(): void {
    for (const [characterId, socket] of this.sockets.entries()) {
      if (socket.readyState !== WebSocket.OPEN) {
        continue;
      }
      const player = this.deps.simulation.getPlayer(characterId);
      if (!player) {
        continue;
      }
      this.sendJson(socket, {
        type: "chunks",
        chunks: getChunksAroundPosition(
          this.deps.simulation.map,
          player.position.x,
          player.position.z
        ),
      });
    }
  }

  public closeAll(): void {
    for (const socket of this.sockets.values()) {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }
    this.sockets.clear();
    this.socketSubscribedEntities.clear();
  }

  private async handleRawMessage(
    socket: WebSocket,
    session: SocketSession,
    raw: unknown
  ): Promise<void> {
    const message = parseClientMessage(raw);
    if (!message) {
      return;
    }
    const handler = this.messageHandlers[message.type] as MessageHandler<typeof message.type>;
    await handler(socket, session, message);
  }

  private async handleHello(
    socket: WebSocket,
    session: SocketSession,
    message: Extract<ClientSocketMessage, { type: "hello" }>
  ): Promise<void> {
    const join = await this.validateJoinTicket(socket, message.ticket);
    if (!join) {
      return;
    }

    const player = await this.deps.characterRepository.loadCharacter(
      join.characterId,
      this.deps.simulation.map
    );
    if (!player) {
      this.rejectSocket(socket, "Character not found.");
      return;
    }

    this.deps.simulation.addPlayer(player);
    this.sockets.set(player.id, socket);
    session.characterId = player.id;
    await this.deps.redis.del(`join:${message.ticket}`);

    this.sendWelcome(socket, player);
  }

  private async validateJoinTicket(
    socket: WebSocket,
    ticket: string
  ): Promise<JoinTicketPayload | null> {
    const joinValue = await this.deps.redis.get(`join:${ticket}`);
    if (!joinValue) {
      this.rejectSocket(socket, "Join ticket expired.");
      return null;
    }

    const join = parseJoinTicket(joinValue);
    if (!join) {
      this.rejectSocket(socket, "Join ticket expired.");
      return null;
    }

    if (join.realmId !== this.deps.realmId) {
      this.rejectSocket(socket, "Ticket is for another realm.");
      return null;
    }

    return join;
  }

  private sendWelcome(socket: WebSocket, player: PlayerActor): void {
    const visible = this.deps.simulation.getVisibleSnapshotsFor(player.id);
    if (!visible) {
      return;
    }

    this.socketSubscribedEntities.set(player.id, visible.inRangeEntityIds);
    const initial: InitialWorldPayload = {
      realmId: this.deps.realmId,
      playerId: player.playerId,
      characterId: player.id,
      mapId: this.deps.simulation.map.mapId,
      chunks: getChunksAroundPosition(
        this.deps.simulation.map,
        player.position.x,
        player.position.z
      ),
      player: visible.self,
      entities: visible.entities,
    };
    this.sendJson(socket, { type: "welcome", payload: initial });
  }

  private handleMove(session: SocketSession, message: ClientMovementInput): void {
    const player = this.getAuthenticatedPlayer(session);
    if (player) {
      player.setDirection(message.direction);
    }
  }

  private handleJump(session: SocketSession): void {
    const player = this.getAuthenticatedPlayer(session);
    if (player) {
      this.deps.simulation.applyJump(player.id);
    }
  }

  private handleSubscribeChunks(
    socket: WebSocket,
    session: SocketSession,
    message: Extract<ClientSocketMessage, { type: "subscribeChunks" }>
  ): void {
    const player = this.getAuthenticatedPlayer(session);
    if (!player) {
      return;
    }
    this.sendJson(socket, {
      type: "chunks",
      chunks: getNeighborChunks(this.deps.simulation.map, message.centerChunkId),
    });
  }

  private async handleChat(
    socket: WebSocket,
    session: SocketSession,
    message: ClientChatMessage
  ): Promise<void> {
    const player = this.getAuthenticatedPlayer(session);
    if (!player) {
      return;
    }
    await this.deps.chatDispatcher.dispatch(
      {
        sender: player,
        senderSocket: socket,
        players: this.deps.simulation.getPlayers(),
        sockets: this.sockets,
        rateLimiter: this.deps.rateLimiter,
      },
      message
    );
  }

  private async handleClose(session: SocketSession): Promise<void> {
    if (!session.characterId) {
      return;
    }
    const character = this.deps.simulation.removePlayer(session.characterId);
    if (character) {
      await this.deps.characterRepository.persistCharacter(character);
      this.deps.rateLimiter.reset(character.playerId);
    }
    this.sockets.delete(session.characterId);
    this.socketSubscribedEntities.delete(session.characterId);
  }

  private getAuthenticatedPlayer(session: SocketSession): PlayerActor | null {
    if (!session.characterId) {
      return null;
    }
    return this.deps.simulation.getPlayer(session.characterId) ?? null;
  }

  private sendDespawns(
    socket: WebSocket,
    prevSubscribed: ReadonlySet<string>,
    inRangeEntityIds: ReadonlySet<string>
  ): void {
    for (const prevId of prevSubscribed) {
      if (!inRangeEntityIds.has(prevId)) {
        this.sendJson(socket, { type: "entityDespawn", entityId: prevId });
      }
    }
  }

  private rejectSocket(socket: WebSocket, message: string): void {
    this.sendJson(socket, { type: "error", message });
    socket.close();
  }

  private sendJson(socket: WebSocket, payload: ServerSocketMessage): void {
    socket.send(JSON.stringify(payload));
  }
}
