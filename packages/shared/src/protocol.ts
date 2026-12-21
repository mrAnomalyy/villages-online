import type { CharacterBodyType } from "./auth";
import type { ChatChannel } from "./chat";
import type { TerrainChunkDTO, Vector3Like } from "./world";

export type EntitySnapshot = {
  id: string;
  kind: "player" | "npc";
  label: string;
  bodyType?: CharacterBodyType;
  position: Vector3Like;
  velocityY?: number;
  chunkId: string;
};

export type InitialWorldPayload = {
  realmId: string;
  playerId: string;
  characterId: string;
  mapId: string;
  chunks: TerrainChunkDTO[];
  player: EntitySnapshot;
  entities: EntitySnapshot[];
};

export type ClientMovementInput = {
  type: "move";
  sequence: number;
  direction: {
    x: number;
    z: number;
  };
  running: boolean;
};

export type ClientJumpInput = {
  type: "jump";
  sequence: number;
};

export type ClientChatMessage = {
  type: "chat";
  channel: ChatChannel;
  text: string;
  targetNickname?: string;
};

export type ServerChatMessage = {
  type: "chatMessage";
  id: string;
  senderId: string;
  senderNickname: string;
  channel: ChatChannel;
  text: string;
  position?: Vector3Like;
  targetNickname?: string;
  timestamp: number;
};

export type ClientSocketMessage =
  | {
      type: "hello";
      ticket: string;
    }
  | ClientMovementInput
  | ClientJumpInput
  | {
      type: "subscribeChunks";
      centerChunkId: string;
    }
  | ClientChatMessage;

export type EntityDespawnMessage = {
  type: "entityDespawn";
  entityId: string;
};

export type ServerSocketMessage =
  | {
      type: "welcome";
      payload: InitialWorldPayload;
    }
  | {
      type: "snapshot";
      self: EntitySnapshot;
      entities: EntitySnapshot[];
    }
  | {
      type: "chunks";
      chunks: TerrainChunkDTO[];
    }
  | {
      type: "error";
      message: string;
    }
  | EntityDespawnMessage
  | ServerChatMessage;
