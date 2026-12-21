"use client";

import { useEffect, useRef } from "react";
import { SURFACE_MATERIAL_GRASS, type MapAsset } from "@villages/shared";
import {
  EditorSceneController,
  type EditorSceneState,
} from "../controllers/editor-scene-controller";
import type { EditorSnapshot } from "../store/map-editor-state";
import type { MapEditorStore } from "../store/map-editor-store";

type EditorCanvasProps = {
  store: MapEditorStore;
  snapshot: EditorSnapshot;
  map: MapAsset;
};

function buildSceneState(snapshot: EditorSnapshot, map: MapAsset): EditorSceneState {
  return {
    map,
    mode: snapshot.mode,
    brushRadius:
      snapshot.mode === "proc_brush" ? snapshot.procBrushConfig.radius : snapshot.brushRadius,
    surfaceMaterial: snapshot.modifiers.shiftPressed
      ? SURFACE_MATERIAL_GRASS
      : snapshot.surfaceMaterial,
    selectedChunkId: snapshot.selectedChunkId,
    selectedNpcId: snapshot.selectedNpcId,
  };
}

/**
 * Thin canvas mount delegating Babylon.js viewport lifecycle and input to EditorSceneController.
 */
export function EditorCanvas({ store, snapshot, map }: EditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<EditorSceneController | null>(null);
  const latestSceneState = buildSceneState(snapshot, map);
  const initialSceneStateRef = useRef(latestSceneState);
  initialSceneStateRef.current = latestSceneState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const controller = new EditorSceneController(canvas, {
      initialState: initialSceneStateRef.current,
      toolRegistry: store.toolRegistry,
      callbacks: {
        onTerrainPick: store.applyTerrainPick,
        onNpcPick: store.selectNpcFromCanvas,
        onCameraHeadingChange: store.setCameraHeading,
        onSpacePanningChange: store.setSpacePanning,
        onStrokeStart: store.startStroke,
        onStrokeEnd: store.endStroke,
      },
    });
    controllerRef.current = controller;
    void controller.mount();

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [store]);

  useEffect(() => {
    controllerRef.current?.updateState(latestSceneState);
  });

  return (
    <canvas ref={canvasRef} className="editor-canvas" data-testid="editor-canvas" tabIndex={0} />
  );
}
