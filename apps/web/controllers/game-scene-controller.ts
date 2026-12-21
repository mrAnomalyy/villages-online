import type * as BabylonCore from "@babylonjs/core";
import type { ArcRotateCamera, Scene, Vector3 } from "@babylonjs/core";
import type {
  EntityDespawnMessage,
  EntitySnapshot,
  InitialWorldPayload,
  ServerChatMessage,
  TerrainChunkDTO,
} from "@villages/shared";
import { BabylonViewportController, TerrainSceneController } from "@villages/world";
import { EntityRenderer } from "./entity-renderer";
import { PlayerInputController, type PlayerInputCallbacks } from "./player-input-controller";
import { SpeechBubbleManager } from "./speech-bubble-manager";

const DEFAULT_WATER_LEVEL = 0.6;
const CAMERA_FOLLOW_LERP = 0.15;
const CAMERA_LOWER_RADIUS = 28;
const CAMERA_UPPER_RADIUS = 48;
const CAMERA_WHEEL_PRECISION = 50;

export type GameSceneOptions = {
  world: InitialWorldPayload;
  entities: EntitySnapshot[];
  callbacks: PlayerInputCallbacks;
};

/**
 * Coordinates the client 3D Babylon.js viewport, terrain chunk updates, entity rendering,
 * overhead speech bubbles, and camera-relative player movement input.
 */
export class GameSceneController extends BabylonViewportController {
  private world: InitialWorldPayload;
  private entities: EntitySnapshot[];
  private callbacks: PlayerInputCallbacks;
  private lastSyncedChunks: TerrainChunkDTO[] = [];

  private camera: ArcRotateCamera | null = null;
  private cameraTarget: Vector3 | null = null;
  private terrainController: TerrainSceneController | null = null;
  private entityRenderer: EntityRenderer | null = null;
  private speechBubbleManager: SpeechBubbleManager | null = null;
  private inputController: PlayerInputController | null = null;
  private readonly customDespawnListener: (event: Event) => void;

  constructor(canvas: HTMLCanvasElement, options: GameSceneOptions) {
    super(canvas);
    this.world = options.world;
    this.entities = options.entities;
    this.callbacks = options.callbacks;
    this.customDespawnListener = (event) => {
      const customEvent = event as CustomEvent<EntityDespawnMessage>;
      if (customEvent.detail?.type === "entityDespawn") {
        this.handleDespawnMessage(customEvent.detail);
      }
    };
  }

  public setWorld(world: InitialWorldPayload): void {
    const previousChunks = this.lastSyncedChunks;
    this.world = world;

    if (this.terrainController && world.chunks !== previousChunks) {
      this.terrainController.syncMap(
        { chunks: world.chunks, waterLevel: DEFAULT_WATER_LEVEL },
        { chunks: previousChunks, waterLevel: DEFAULT_WATER_LEVEL }
      );
      this.lastSyncedChunks = world.chunks;
    }
  }

  public setEntities(entities: EntitySnapshot[]): void {
    this.entities = entities;
  }

  public setCallbacks(callbacks: PlayerInputCallbacks): void {
    this.callbacks = callbacks;
    this.inputController?.updateCallbacks(callbacks);
  }

  public handleChatMessage(message: ServerChatMessage): void {
    this.speechBubbleManager?.showMessage(message, this.world.player, this.entities);
  }

  public handleDespawnMessage(message: EntityDespawnMessage): void {
    if (message.type !== "entityDespawn") {
      return;
    }
    this.entities = this.entities.filter((entity) => entity.id !== message.entityId);
    this.entityRenderer?.despawnEntity(message.entityId);
  }

  protected onSceneReady(scene: Scene, babylon: typeof BabylonCore): void {
    scene.clearColor.set(0.05, 0.09, 0.14, 1);

    const camera = this.createCamera(scene, babylon);
    this.camera = camera;
    this.cameraTarget = new babylon.Vector3(
      this.world.player.position.x,
      0,
      this.world.player.position.z
    );

    const light = new babylon.DirectionalLight("sun", new babylon.Vector3(-1, -2, -1), scene);
    light.intensity = 1.5;

    this.lastSyncedChunks = this.world.chunks;
    this.terrainController = new TerrainSceneController(babylon, scene, {
      chunks: this.world.chunks,
      waterLevel: DEFAULT_WATER_LEVEL,
    });

    this.entityRenderer = new EntityRenderer(babylon, scene, this.world.player);
    this.entityRenderer.syncEntities(this.entities);
    this.speechBubbleManager = new SpeechBubbleManager(babylon, scene);

    this.inputController = new PlayerInputController(this.callbacks);
    this.inputController.updateCameraBasis(camera);
    this.inputController.attach();

    window.addEventListener("villages:entityDespawn", this.customDespawnListener);
  }

  protected onRenderFrame(_dt: number): void {
    if (!this.camera || !this.cameraTarget) {
      return;
    }

    this.inputController?.updateCameraBasis(this.camera);
    this.entityRenderer?.updatePlayer(this.world.player);
    this.entityRenderer?.syncEntities(this.entities);

    this.cameraTarget.x +=
      (this.world.player.position.x - this.cameraTarget.x) * CAMERA_FOLLOW_LERP;
    this.cameraTarget.z +=
      (this.world.player.position.z - this.cameraTarget.z) * CAMERA_FOLLOW_LERP;
    this.camera.target.copyFrom(this.cameraTarget);

    this.speechBubbleManager?.update(this.world.player, this.entities);
  }

  protected onDispose(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("villages:entityDespawn", this.customDespawnListener);
    }
    this.inputController?.dispose();
    this.speechBubbleManager?.dispose();
    this.entityRenderer?.dispose();
    this.terrainController?.dispose();

    this.inputController = null;
    this.speechBubbleManager = null;
    this.entityRenderer = null;
    this.terrainController = null;
    this.camera = null;
    this.cameraTarget = null;
  }

  private createCamera(scene: Scene, babylon: typeof BabylonCore): ArcRotateCamera {
    const camera = new babylon.ArcRotateCamera(
      "camera",
      -Math.PI / 4,
      1.1,
      42,
      new babylon.Vector3(8, 0, 8),
      scene
    );
    camera.lowerRadiusLimit = CAMERA_LOWER_RADIUS;
    camera.upperRadiusLimit = CAMERA_UPPER_RADIUS;
    camera.wheelPrecision = CAMERA_WHEEL_PRECISION;
    camera.inputs.clear();
    camera.attachControl(this.canvas, true);
    return camera;
  }
}
