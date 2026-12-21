import type * as BabylonCore from "@babylonjs/core";
import type { Engine, EngineOptions, Scene } from "@babylonjs/core";

export type BabylonViewportOptions = {
  antialias?: boolean;
  engineOptions?: EngineOptions;
  configureLogger?: boolean;
};

const MILLISECONDS_PER_SECOND = 1000;

/**
 * SSR-safe base controller encapsulating client-only dynamic `@babylonjs/core` loading,
 * Engine/Scene lifecycle, window resize handling, render loop hooks, and deterministic disposal.
 */
export abstract class BabylonViewportController {
  protected readonly canvas: HTMLCanvasElement;
  protected readonly viewportOptions: BabylonViewportOptions;
  protected babylon: typeof BabylonCore | null = null;
  protected engine: Engine | null = null;
  protected scene: Scene | null = null;

  private disposed = false;
  private mounted = false;
  private resizeListener: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, viewportOptions: BabylonViewportOptions = {}) {
    this.canvas = canvas;
    this.viewportOptions = viewportOptions;
  }

  public async mount(): Promise<void> {
    if (this.disposed || this.mounted) {
      return;
    }
    this.mounted = true;

    const babylon = await import("@babylonjs/core");
    if (this.disposed) {
      return;
    }

    if (this.viewportOptions.configureLogger ?? true) {
      babylon.Logger.LogLevels = babylon.Logger.WarningLogLevel | babylon.Logger.ErrorLogLevel;
    }

    const engine = new babylon.Engine(
      this.canvas,
      this.viewportOptions.antialias ?? true,
      this.viewportOptions.engineOptions
    );
    const scene = new babylon.Scene(engine);

    this.babylon = babylon;
    this.engine = engine;
    this.scene = scene;
    this.registerResizeHandler();

    await this.onSceneReady(scene, babylon);
    if (this.disposed) {
      this.cleanupResources();
      return;
    }

    this.startRenderLoop(engine);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.onDispose();
    this.cleanupResources();
  }

  protected isDisposed(): boolean {
    return this.disposed;
  }

  protected onDispose(): void {
    // Subclasses may release custom Babylon resources and listeners before scene/engine disposal.
  }

  protected abstract onSceneReady(scene: Scene, babylon: typeof BabylonCore): Promise<void> | void;

  protected abstract onRenderFrame(dt: number): void;

  private registerResizeHandler(): void {
    if (typeof window === "undefined") {
      return;
    }
    this.resizeListener = () => {
      this.engine?.resize();
    };
    window.addEventListener("resize", this.resizeListener);
  }

  private startRenderLoop(engine: Engine): void {
    engine.runRenderLoop(() => {
      if (this.disposed || !this.scene) {
        return;
      }
      const dt = engine.getDeltaTime() / MILLISECONDS_PER_SECOND;
      this.onRenderFrame(dt);
      this.scene.render();
    });
  }

  private cleanupResources(): void {
    if (typeof window !== "undefined" && this.resizeListener) {
      window.removeEventListener("resize", this.resizeListener);
      this.resizeListener = null;
    }
    this.engine?.stopRenderLoop();
    this.scene?.dispose();
    this.engine?.dispose();
    this.scene = null;
    this.engine = null;
    this.babylon = null;
  }
}
