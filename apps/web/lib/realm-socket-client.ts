import type {
  ClientChatMessage,
  ClientSocketMessage,
  EntityDespawnMessage,
  InitialWorldPayload,
  ServerChatMessage,
  ServerSocketMessage,
} from "@villages/shared";
import { resolveChunkIdForPosition } from "@villages/world";

export type WelcomeSocketMessage = Extract<ServerSocketMessage, { type: "welcome" }>;
export type SnapshotSocketMessage = Extract<ServerSocketMessage, { type: "snapshot" }>;
export type ChunksSocketMessage = Extract<ServerSocketMessage, { type: "chunks" }>;
export type ErrorSocketMessage = Extract<ServerSocketMessage, { type: "error" }>;

export type RealmSocketEventMap = {
  welcome: WelcomeSocketMessage;
  snapshot: SnapshotSocketMessage;
  chunks: ChunksSocketMessage;
  entityDespawn: EntityDespawnMessage;
  chatMessage: ServerChatMessage;
  error: ErrorSocketMessage;
  close: CloseEvent;
};

type EventHandler<K extends keyof RealmSocketEventMap> = (payload: RealmSocketEventMap[K]) => void;
type GenericHandler = (payload: RealmSocketEventMap[keyof RealmSocketEventMap]) => void;

const REALM_ALPHA_PORT = 4101;
const REALM_BETA_PORT = 4102;

/**
 * Manages the WebSocket connection to an authoritative Realm server, including
 * handshake, typed event dispatch, chunk subscription tracking, and client commands.
 */
export class RealmSocketClient {
  private socket: WebSocket | null = null;
  private lastSubscribedChunkId: string | null = null;
  private readonly listeners = new Map<keyof RealmSocketEventMap, Set<GenericHandler>>();

  public static resolveSocketUrl(realmId: string): string {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const host = window.location.hostname;
    const port = realmId === "beta" ? REALM_BETA_PORT : REALM_ALPHA_PORT;
    if (host === "web") {
      return `${protocol}://realm-${realmId}:${port}/ws`;
    }
    return `${protocol}://${host}:${port}/ws`;
  }

  public on(event: "welcome", handler: EventHandler<"welcome">): () => void;
  public on(event: "snapshot", handler: EventHandler<"snapshot">): () => void;
  public on(event: "chunks", handler: EventHandler<"chunks">): () => void;
  public on(event: "entityDespawn", handler: EventHandler<"entityDespawn">): () => void;
  public on(event: "chatMessage", handler: EventHandler<"chatMessage">): () => void;
  public on(event: "error", handler: EventHandler<"error">): () => void;
  public on(event: "close", handler: EventHandler<"close">): () => void;
  public on<K extends keyof RealmSocketEventMap>(event: K, handler: EventHandler<K>): () => void {
    const existing = this.listeners.get(event) ?? new Set<GenericHandler>();
    const wrapped = handler as GenericHandler;
    existing.add(wrapped);
    this.listeners.set(event, existing);

    return () => {
      existing.delete(wrapped);
    };
  }

  public connect(url: string, ticket: string): Promise<InitialWorldPayload> {
    this.dispose();
    const socket = new WebSocket(url);
    this.socket = socket;

    return new Promise<InitialWorldPayload>((resolve, reject) => {
      let handshakeSettled = false;

      socket.addEventListener("open", () => {
        this.send({ type: "hello", ticket });
      });

      socket.addEventListener("message", (event) => {
        const message = JSON.parse(event.data as string) as ServerSocketMessage;
        handshakeSettled = this.handleMessage(message, handshakeSettled, resolve, reject);
      });

      socket.addEventListener("error", () => {
        if (!handshakeSettled) {
          handshakeSettled = true;
          reject(new Error("Realm socket failed."));
        }
      });

      socket.addEventListener("close", (event) => {
        this.emit("close", event);
      });
    });
  }

  public ensureChunkSubscription(centerChunkId: string): void {
    if (this.lastSubscribedChunkId === centerChunkId) {
      return;
    }
    this.lastSubscribedChunkId = centerChunkId;
    this.send({ type: "subscribeChunks", centerChunkId });
  }

  public sendMove(direction: { x: number; z: number }, running = true): void {
    this.send({
      type: "move",
      sequence: Date.now(),
      direction,
      running,
    });
  }

  public sendJump(): void {
    this.send({
      type: "jump",
      sequence: Date.now(),
    });
  }

  public sendChat(message: ClientChatMessage): void {
    this.send(message);
  }

  public dispose(): void {
    this.lastSubscribedChunkId = null;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  private send(payload: ClientSocketMessage): void {
    this.socket?.send(JSON.stringify(payload));
  }

  private handleMessage(
    message: ServerSocketMessage,
    handshakeSettled: boolean,
    resolve: (world: InitialWorldPayload) => void,
    reject: (reason: Error) => void
  ): boolean {
    if (message.type === "welcome") {
      this.lastSubscribedChunkId = resolveChunkIdForPosition(
        message.payload.player.position.x,
        message.payload.player.position.z
      );
      this.emit("welcome", message);
      if (!handshakeSettled) {
        resolve(message.payload);
        return true;
      }
      return handshakeSettled;
    }

    if (message.type === "error" && !handshakeSettled) {
      this.emit("error", message);
      reject(new Error(message.message));
      return true;
    }

    this.emit(message.type, message);
    return handshakeSettled;
  }

  private emit<K extends keyof RealmSocketEventMap>(
    event: K,
    payload: RealmSocketEventMap[K]
  ): void {
    const handlers = this.listeners.get(event);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      (handler as EventHandler<K>)(payload);
    }
  }
}
