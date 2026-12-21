import type { ArcRotateCamera } from "@babylonjs/core";
import { isEditableDomElement } from "@villages/world";

export type MovementDirection = {
  x: number;
  z: number;
};

export type PlayerInputCallbacks = {
  onMove: (direction: MovementDirection) => void;
  onJump: () => void;
};

const MOVEMENT_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);

/**
 * Captures keyboard WASD movement and Space jump input, projecting movement
 * onto the active camera's horizontal ground basis.
 */
export class PlayerInputController {
  private callbacks: PlayerInputCallbacks;
  private readonly pressedKeys = new Set<string>();
  private cameraForward: MovementDirection = { x: 0, z: 1 };
  private cameraRight: MovementDirection = { x: 1, z: 0 };
  private attached = false;
  private readonly handleKeyDown: (event: KeyboardEvent) => void;
  private readonly handleKeyUp: (event: KeyboardEvent) => void;
  private readonly handleBlur: () => void;

  constructor(callbacks: PlayerInputCallbacks) {
    this.callbacks = callbacks;
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleKeyUp = (event) => this.onKeyUp(event);
    this.handleBlur = () => this.onWindowBlur();
  }

  public attach(): void {
    if (this.attached || typeof window === "undefined") {
      return;
    }
    this.attached = true;
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
  }

  public updateCallbacks(callbacks: PlayerInputCallbacks): void {
    this.callbacks = callbacks;
  }

  public updateCameraBasis(camera: ArcRotateCamera): void {
    const dx = camera.target.x - camera.position.x;
    const dz = camera.target.z - camera.position.z;
    const length = Math.hypot(dx, dz);
    if (length === 0) {
      return;
    }
    const fx = dx / length;
    const fz = dz / length;
    this.cameraForward = { x: fx, z: fz };
    this.cameraRight = { x: -fz, z: fx };
  }

  public dispose(): void {
    this.pressedKeys.clear();
    this.callbacks.onMove({ x: 0, z: 0 });
    if (!this.attached || typeof window === "undefined") {
      return;
    }
    this.attached = false;
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (isEditableDomElement(event.target)) {
      return;
    }
    if (event.code === "Space" || MOVEMENT_KEYS.has(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) {
      return;
    }
    if (event.code === "Space") {
      this.callbacks.onJump();
      return;
    }
    if (MOVEMENT_KEYS.has(event.code)) {
      this.pressedKeys.add(event.code);
      this.emitDirection();
    }
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (MOVEMENT_KEYS.has(event.code)) {
      this.pressedKeys.delete(event.code);
      this.emitDirection();
    }
  }

  private onWindowBlur(): void {
    if (this.pressedKeys.size === 0) {
      return;
    }
    this.pressedKeys.clear();
    this.callbacks.onMove({ x: 0, z: 0 });
  }

  private emitDirection(): void {
    const vertical = Number(this.pressedKeys.has("KeyW")) - Number(this.pressedKeys.has("KeyS"));
    const horizontal = Number(this.pressedKeys.has("KeyA")) - Number(this.pressedKeys.has("KeyD"));
    const rawX = this.cameraForward.x * vertical + this.cameraRight.x * horizontal;
    const rawZ = this.cameraForward.z * vertical + this.cameraRight.z * horizontal;
    const length = Math.hypot(rawX, rawZ);

    if (length === 0) {
      this.callbacks.onMove({ x: 0, z: 0 });
      return;
    }

    this.callbacks.onMove({
      x: rawX / length,
      z: rawZ / length,
    });
  }
}
