import type * as BabylonCore from "@babylonjs/core";
import type { ArcRotateCamera, Camera, Engine, Observer, Scene } from "@babylonjs/core";
import { isEditableDomElement } from "@villages/world";

export type EditorCameraOptions = {
  core: typeof BabylonCore;
  scene: Scene;
  engine: Engine;
  canvas: HTMLCanvasElement;
  chunkSize: number;
  onHeadingChange: (headingDegrees: number) => void;
  onSpacePanningChange: (enabled: boolean) => void;
};

type MovementState = {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
};

const CAMERA_BETA = 1;
const CAMERA_WHEEL_PRECISION = 8;
const CAMERA_PANNING_SENSIBILITY = 280;
const MIN_CAMERA_RADIUS = 24;
const MIN_UPPER_RADIUS = 96;
const MIN_START_RADIUS = 38;
const START_RADIUS_FACTOR = 0.95;
const LOWER_RADIUS_FACTOR = 0.25;
const UPPER_RADIUS_FACTOR = 3;
const RADIANS_TO_DEGREES = 180 / Math.PI;
const FULL_CIRCLE_DEGREES = 360;
const MIN_PAN_SPEED = 14;
const PAN_RADIUS_SPEED_FACTOR = 0.9;
const MIN_VIEWPORT_EXTENT = 320;
const DEFAULT_VIEWPORT_EXTENT = 800;

/**
 * Manages the editor ArcRotateCamera, WASD panning, heading updates, and Spacebar pan state.
 */
export class EditorCameraController {
  private readonly core: typeof BabylonCore;
  private readonly engine: Engine;
  private readonly camera: ArcRotateCamera;
  private readonly onHeadingChange: (headingDegrees: number) => void;
  private readonly onSpacePanningChange: (enabled: boolean) => void;
  private readonly movement: MovementState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
  };
  private viewObserver: Observer<Camera> | null = null;
  private spacePanning = false;

  constructor(options: EditorCameraOptions) {
    this.core = options.core;
    this.engine = options.engine;
    this.onHeadingChange = options.onHeadingChange;
    this.onSpacePanningChange = options.onSpacePanningChange;

    this.camera = this.createCamera(options);
    this.setSpacebarPanning(false);
    this.emitHeading();
    this.viewObserver = this.camera.onViewMatrixChangedObservable.add(() => {
      this.emitHeading();
    });

    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.handleKeyDown, true);
      window.addEventListener("keyup", this.handleKeyUp, true);
      window.addEventListener("blur", this.handleBlur);
    }
  }

  public isSpacePanningActive(): boolean {
    return this.spacePanning;
  }

  public setSpacebarPanning(enabled: boolean): void {
    if (this.spacePanning !== enabled) {
      this.spacePanning = enabled;
      this.onSpacePanningChange(enabled);
    }

    const pointerInput = this.camera.inputs.attached.pointers as { buttons?: number[] } | undefined;
    if (pointerInput) {
      pointerInput.buttons = enabled ? [0, 1, 2] : [1, 2];
    }
    this.camera._useCtrlForPanning = false;
    this.camera._panningMouseButton = enabled ? 0 : 2;
    this.camera.panningSensibility = enabled ? CAMERA_PANNING_SENSIBILITY : 0;
  }

  public updateFrame(dtSeconds: number): void {
    const { forward, backward, left, right } = this.movement;
    if (!forward && !backward && !left && !right) {
      return;
    }

    const speed = Math.max(MIN_PAN_SPEED, this.camera.radius * PAN_RADIUS_SPEED_FACTOR) * dtSeconds;
    const horizontal = (left ? 1 : 0) - (right ? 1 : 0);
    const vertical = (forward ? 1 : 0) - (backward ? 1 : 0);
    if (horizontal !== 0 || vertical !== 0) {
      this.panTarget(horizontal, vertical, speed);
    }
  }

  public dispose(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this.handleKeyDown, true);
      window.removeEventListener("keyup", this.handleKeyUp, true);
      window.removeEventListener("blur", this.handleBlur);
    }
    if (this.viewObserver) {
      this.camera.onViewMatrixChangedObservable.remove(this.viewObserver);
      this.viewObserver = null;
    }
    this.resetInput();
  }

  private createCamera(options: EditorCameraOptions): ArcRotateCamera {
    const { ArcRotateCamera, Vector3 } = this.core;
    const { chunkSize, scene, canvas } = options;

    const camera = new ArcRotateCamera(
      "editor-camera",
      -Math.PI / 4,
      CAMERA_BETA,
      Math.max(MIN_START_RADIUS, chunkSize * START_RADIUS_FACTOR),
      new Vector3(chunkSize / 2, 0, chunkSize / 2),
      scene
    );
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = Math.max(MIN_CAMERA_RADIUS, chunkSize * LOWER_RADIUS_FACTOR);
    camera.upperRadiusLimit = Math.max(MIN_UPPER_RADIUS, chunkSize * UPPER_RADIUS_FACTOR);
    camera.wheelPrecision = CAMERA_WHEEL_PRECISION;
    camera.panningSensibility = 0;
    return camera;
  }

  private emitHeading(): void {
    const forward = this.camera.target.subtract(this.camera.position);
    const headingRadians = Math.atan2(forward.x, -forward.z);
    const headingDegrees = headingRadians * RADIANS_TO_DEGREES;
    this.onHeadingChange((headingDegrees + FULL_CIRCLE_DEGREES) % FULL_CIRCLE_DEGREES);
  }

  private panTarget(deltaX: number, deltaY: number, scaleMultiplier: number): void {
    const forward = this.camera.target.subtract(this.camera.position);
    forward.y = 0;
    if (forward.lengthSquared() < 1e-6) {
      return;
    }

    forward.normalize();
    const right = new this.core.Vector3(-forward.z, 0, forward.x);
    const renderWidth = this.engine.getRenderWidth() || DEFAULT_VIEWPORT_EXTENT;
    const renderHeight = this.engine.getRenderHeight() || DEFAULT_VIEWPORT_EXTENT;
    const extent = Math.max(MIN_VIEWPORT_EXTENT, Math.min(renderWidth, renderHeight));
    const scale = (this.camera.radius / extent) * scaleMultiplier;

    this.camera.target.addInPlace(right.scale(deltaX * scale));
    this.camera.target.addInPlace(forward.scale(deltaY * scale));
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isEditableDomElement(event.target)) {
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      this.setSpacebarPanning(true);
      return;
    }
    if (!event.defaultPrevented) {
      this.setMovementKey(event.code, true);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "Space") {
      this.setSpacebarPanning(false);
    }
    this.setMovementKey(event.code, false);
  };

  private readonly handleBlur = (): void => {
    this.resetInput();
  };

  private setMovementKey(code: string, active: boolean): void {
    if (code === "KeyW") {
      this.movement.forward = active;
    } else if (code === "KeyS") {
      this.movement.backward = active;
    } else if (code === "KeyA") {
      this.movement.left = active;
    } else if (code === "KeyD") {
      this.movement.right = active;
    }
  }

  private resetInput(): void {
    this.movement.forward = false;
    this.movement.backward = false;
    this.movement.left = false;
    this.movement.right = false;
    this.setSpacebarPanning(false);
  }
}
