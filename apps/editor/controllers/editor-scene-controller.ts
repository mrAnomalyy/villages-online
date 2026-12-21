import type * as BabylonCore from "@babylonjs/core";
import type { Scene } from "@babylonjs/core";
import type { MapAsset, SurfaceMaterialId } from "@villages/shared";
import { BabylonViewportController, TerrainSceneController } from "@villages/world";
import type { EditorMode, TerrainPick } from "../tools/editor-tool";
import type { ToolRegistry } from "../tools/tool-registry";
import { EditorCameraController } from "./editor-camera-controller";
import { EditorOverlayManager } from "./editor-overlay-manager";
import { resolveTerrainPickFromScene, type PickMetadata } from "./editor-pick-resolver";

export type EditorSceneState = {
  map: MapAsset;
  mode: EditorMode;
  brushRadius: number;
  surfaceMaterial: SurfaceMaterialId;
  selectedChunkId: string | null;
  selectedNpcId: string | null;
};

export type EditorSceneCallbacks = {
  onTerrainPick: (pick: TerrainPick) => void;
  onNpcPick: (npcId: string) => void;
  onCameraHeadingChange: (headingDegrees: number) => void;
  onSpacePanningChange: (enabled: boolean) => void;
  onStrokeStart?: () => void;
  onStrokeEnd?: () => void;
};

export type EditorSceneControllerOptions = {
  initialState: EditorSceneState;
  toolRegistry: ToolRegistry;
  callbacks: EditorSceneCallbacks;
};

const PAINT_INTERVAL_MS = 70;
const LIGHT_INTENSITY = 1.2;

/**
 * Coordinates the Babylon.js editor viewport, terrain visuals, camera, overlays, and pointer tools.
 */
export class EditorSceneController extends BabylonViewportController {
  private readonly toolRegistry: ToolRegistry;
  private readonly callbacks: EditorSceneCallbacks;
  private state: EditorSceneState;
  private renderedMap: MapAsset | null = null;
  private terrainController: TerrainSceneController | null = null;
  private cameraController: EditorCameraController | null = null;
  private overlayManager: EditorOverlayManager | null = null;
  private hoverPick: TerrainPick | null = null;
  private leftPointerDown = false;
  private strokeActive = false;
  private panning = false;
  private lastPaintAt = 0;

  constructor(canvas: HTMLCanvasElement, options: EditorSceneControllerOptions) {
    super(canvas, { antialias: true, configureLogger: false });
    this.state = options.initialState;
    this.toolRegistry = options.toolRegistry;
    this.callbacks = options.callbacks;
  }

  public updateState(nextState: EditorSceneState): void {
    this.state = nextState;
    if (!this.scene || !this.terrainController || !this.overlayManager) {
      return;
    }

    if (this.renderedMap !== nextState.map) {
      this.syncScene();
      return;
    }

    this.syncSelectionState();
  }

  protected onSceneReady(scene: Scene, core: typeof BabylonCore): void {
    if (!this.engine) {
      return;
    }

    scene.clearColor.set(0.06, 0.11, 0.16, 1);
    const light = new core.HemisphericLight("editor-light", new core.Vector3(0.2, 1, 0.1), scene);
    light.intensity = LIGHT_INTENSITY;

    this.cameraController = new EditorCameraController({
      core,
      scene,
      engine: this.engine,
      canvas: this.canvas,
      chunkSize: this.state.map.chunkSize,
      onHeadingChange: this.callbacks.onCameraHeadingChange,
      onSpacePanningChange: (enabled) => {
        if (!enabled) {
          this.panning = false;
        }
        this.callbacks.onSpacePanningChange(enabled);
      },
    });
    this.overlayManager = new EditorOverlayManager(core, scene);
    this.syncScene();
    this.togglePointerListeners(true);
  }

  protected onRenderFrame(dt: number): void {
    this.cameraController?.updateFrame(dt);

    const canContinuouslyPaint =
      this.leftPointerDown &&
      !this.panning &&
      this.toolRegistry.isBrushMode(this.state.mode) &&
      this.hoverPick !== null;

    if (!canContinuouslyPaint || !this.hoverPick) {
      return;
    }

    const now = performance.now();
    if (now - this.lastPaintAt >= PAINT_INTERVAL_MS) {
      this.callbacks.onTerrainPick(this.hoverPick);
      this.lastPaintAt = now;
    }
  }

  protected onDispose(): void {
    this.togglePointerListeners(false);
    this.resetPointerState();
    this.cameraController?.dispose();
    this.cameraController = null;
    this.terrainController?.dispose();
    this.terrainController = null;
    this.overlayManager?.dispose();
    this.overlayManager = null;
  }

  private syncScene(): void {
    if (!this.babylon || !this.scene || !this.overlayManager) {
      return;
    }

    if (!this.terrainController) {
      this.terrainController = new TerrainSceneController(
        this.babylon,
        this.scene,
        {
          chunks: this.state.map.chunks,
          waterLevel: this.state.map.waterLevel,
        },
        { dynamicTerrain: true, flatShaded: false }
      );
    } else {
      this.terrainController.syncMap(this.state.map, this.renderedMap ?? undefined);
    }

    this.renderedMap = this.state.map;
    this.overlayManager.syncNpcMeshes(this.state.map, this.state.selectedNpcId);
    this.syncSelectionState();
  }

  private syncSelectionState(): void {
    if (!this.overlayManager) {
      return;
    }
    this.overlayManager.syncSelectionState(
      this.state.map,
      this.state.selectedChunkId,
      this.state.selectedNpcId
    );
    this.syncBrushPreview();
  }

  private syncBrushPreview(): void {
    this.overlayManager?.syncBrushPreview({
      map: this.state.map,
      mode: this.state.mode,
      brushRadius: this.state.brushRadius,
      surfaceMaterial: this.state.surfaceMaterial,
      hoverPick: this.hoverPick,
      toolRegistry: this.toolRegistry,
    });
  }

  private togglePointerListeners(attach: boolean): void {
    if (attach) {
      this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
      window.addEventListener("pointerdown", this.handlePointerDown, true);
      window.addEventListener("pointermove", this.handlePointerMove, true);
      window.addEventListener("pointerup", this.handlePointerUp, true);
      window.addEventListener("blur", this.handleBlur);
      return;
    }
    this.canvas.removeEventListener("wheel", this.handleWheel);
    window.removeEventListener("pointerdown", this.handlePointerDown, true);
    window.removeEventListener("pointermove", this.handlePointerMove, true);
    window.removeEventListener("pointerup", this.handlePointerUp, true);
    window.removeEventListener("blur", this.handleBlur);
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.resetPointerState();
  };

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.leftPointerDown || event.target !== this.canvas) {
      return;
    }
    if (!this.isInsideCanvas(event) || !this.scene) {
      return;
    }

    event.preventDefault();
    this.canvas.focus();
    if (this.cameraController?.isSpacePanningActive()) {
      this.panning = true;
      return;
    }

    this.beginPointerAction(event);
  };

  private beginPointerAction(event: PointerEvent): void {
    if (!this.scene) {
      return;
    }

    this.leftPointerDown = true;
    if (this.toolRegistry.isBrushMode(this.state.mode)) {
      this.strokeActive = true;
      this.callbacks.onStrokeStart?.();
    }

    const pos = this.getPointerPosition(event);
    const pick = this.scene.pick(pos.x, pos.y);
    const metadata = pick?.hit ? (pick.pickedMesh?.metadata as PickMetadata) : undefined;
    if (metadata?.kind === "npc") {
      this.callbacks.onNpcPick(metadata.npcId);
      return;
    }

    const resolvedPick = resolveTerrainPickFromScene(this.scene, this.state.map, pos);
    if (!resolvedPick) {
      return;
    }
    this.hoverPick = resolvedPick;
    this.syncBrushPreview();
    this.callbacks.onTerrainPick(resolvedPick);
    this.lastPaintAt = performance.now();
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.button === 0) {
      this.resetPointerState();
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const primaryPressed = (event.buttons & 1) === 1;
    if (!primaryPressed && this.leftPointerDown) {
      this.resetPointerState();
    }

    if (primaryPressed && this.cameraController?.isSpacePanningActive()) {
      this.panning = true;
      return;
    }

    if (!this.isInsideCanvas(event) || !this.scene) {
      if (!this.leftPointerDown) {
        this.hoverPick = null;
        this.syncBrushPreview();
      }
      return;
    }

    const pos = this.getPointerPosition(event);
    this.hoverPick = resolveTerrainPickFromScene(this.scene, this.state.map, pos);
    this.syncBrushPreview();
  };

  private resetPointerState(): void {
    if (this.strokeActive) {
      this.strokeActive = false;
      this.callbacks.onStrokeEnd?.();
    }
    this.leftPointerDown = false;
    this.panning = false;
  }

  private getPointerPosition(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  private isInsideCanvas(event: PointerEvent): boolean {
    const rect = this.canvas.getBoundingClientRect();
    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  }
}
