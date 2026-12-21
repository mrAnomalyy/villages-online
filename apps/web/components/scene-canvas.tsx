"use client";

import { useEffect, useRef } from "react";
import type {
  EntityDespawnMessage,
  EntitySnapshot,
  InitialWorldPayload,
  ServerChatMessage,
} from "@villages/shared";
import { GameSceneController } from "../controllers/game-scene-controller";

export type BabylonGameCanvasProps = {
  world: InitialWorldPayload;
  entities: EntitySnapshot[];
  latestChatMessage?: ServerChatMessage | null;
  onMove: (direction: { x: number; z: number }) => void;
  onJump: () => void;
  lastDespawnMessage?: EntityDespawnMessage | null;
};

export function BabylonGameCanvas({
  world,
  entities,
  latestChatMessage,
  onMove,
  onJump,
  lastDespawnMessage,
}: BabylonGameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameSceneController | null>(null);
  const initialPropsRef = useRef({ world, entities, onMove, onJump });

  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }

    const {
      world: initWorld,
      entities: initEntities,
      onMove: initMove,
      onJump: initJump,
    } = initialPropsRef.current;
    const controller = new GameSceneController(canvasRef.current, {
      world: initWorld,
      entities: initEntities,
      callbacks: { onMove: initMove, onJump: initJump },
    });
    controllerRef.current = controller;
    void controller.mount();

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setWorld(world);
  }, [world]);

  useEffect(() => {
    controllerRef.current?.setEntities(entities);
  }, [entities]);

  useEffect(() => {
    controllerRef.current?.setCallbacks({ onMove, onJump });
  }, [onJump, onMove]);

  useEffect(() => {
    if (latestChatMessage) {
      controllerRef.current?.handleChatMessage(latestChatMessage);
    }
  }, [latestChatMessage]);

  useEffect(() => {
    if (lastDespawnMessage?.type === "entityDespawn") {
      controllerRef.current?.handleDespawnMessage(lastDespawnMessage);
    }
  }, [lastDespawnMessage]);

  return <canvas ref={canvasRef} data-testid="game-canvas" />;
}

export function handleEntityDespawnMessage(
  entitiesRef: { current: EntitySnapshot[] },
  disposeFn: (entityId: string) => void,
  message: EntityDespawnMessage
): void {
  if (message.type === "entityDespawn") {
    entitiesRef.current = entitiesRef.current.filter((entity) => entity.id !== message.entityId);
    disposeFn(message.entityId);
  }
}
