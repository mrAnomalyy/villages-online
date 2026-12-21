import type { Mesh, Scene, StandardMaterial } from "@babylonjs/core";
import type { MapAsset, TerrainChunkDTO } from "@villages/shared";
import { getChunkResolution } from "../map";
import { areMatricesEqual } from "./matrix-utils";
import {
  TerrainChunkVisual,
  chunkTopologyEqual,
  type BabylonCoreModule,
  type TerrainSceneOptions,
} from "./terrain-chunk-visual";

export type TerrainSceneBundle = {
  terrainMeshes: Mesh[];
  waterMeshes: Mesh[];
  syncMap: (
    map: Pick<MapAsset, "chunks" | "waterLevel">,
    previousMap?: Pick<MapAsset, "chunks" | "waterLevel">
  ) => void;
  dispose: () => void;
};

/**
 * Synchronizes Babylon.js chunk terrain and water visuals with immutable map snapshots.
 */
export class TerrainSceneController implements TerrainSceneBundle {
  public terrainMeshes: Mesh[] = [];
  public waterMeshes: Mesh[] = [];

  private readonly core: BabylonCoreModule;
  private readonly scene: Scene;
  private readonly options: Required<TerrainSceneOptions>;
  private readonly terrainMaterial: StandardMaterial;
  private readonly waterMaterial: StandardMaterial;
  private readonly chunkVisuals = new Map<string, TerrainChunkVisual>();

  constructor(
    core: BabylonCoreModule,
    scene: Scene,
    map: Pick<MapAsset, "chunks" | "waterLevel">,
    options: TerrainSceneOptions = {}
  ) {
    this.core = core;
    this.scene = scene;
    this.options = {
      dynamicTerrain: options.dynamicTerrain ?? false,
      flatShaded: options.flatShaded ?? true,
    };
    this.terrainMaterial = this.createTerrainMaterial();
    this.waterMaterial = this.createWaterMaterial();
    this.syncMap(map);
  }

  public syncMap(
    nextMap: Pick<MapAsset, "chunks" | "waterLevel">,
    previousMap?: Pick<MapAsset, "chunks" | "waterLevel">
  ): void {
    const nextChunkIds = new Set(nextMap.chunks.map((chunk) => chunk.id));
    this.removeMissingChunks(nextChunkIds);

    for (const chunk of nextMap.chunks) {
      this.syncChunk(chunk, nextMap.waterLevel, previousMap);
    }

    this.refreshMeshLists();
  }

  public dispose(): void {
    this.chunkVisuals.forEach((visual) => visual.dispose());
    this.chunkVisuals.clear();
    this.terrainMeshes = [];
    this.waterMeshes = [];
    this.terrainMaterial.dispose();
    this.waterMaterial.dispose();
  }

  private createTerrainMaterial(): StandardMaterial {
    const { Color3, StandardMaterial } = this.core;
    const material = new StandardMaterial("terrain", this.scene);
    // White diffuse acts as a neutral (1, 1, 1) multiplier so per-vertex surface colors render accurately.
    material.diffuseColor = new Color3(1, 1, 1);
    material.specularColor = new Color3(0.04, 0.04, 0.04);
    return material;
  }

  private createWaterMaterial(): StandardMaterial {
    const { Color3, StandardMaterial } = this.core;
    const material = new StandardMaterial("water", this.scene);
    material.diffuseColor = new Color3(0.16, 0.28, 0.45);
    material.alpha = 0.78;
    return material;
  }

  private removeMissingChunks(nextChunkIds: Set<string>): void {
    for (const [chunkId, visual] of this.chunkVisuals.entries()) {
      if (!nextChunkIds.has(chunkId)) {
        visual.dispose();
        this.chunkVisuals.delete(chunkId);
      }
    }
  }

  private syncChunk(
    chunk: TerrainChunkDTO,
    nextWaterLevel: number,
    previousMap?: Pick<MapAsset, "chunks" | "waterLevel">
  ): void {
    const existingVisual = this.chunkVisuals.get(chunk.id);
    const previousChunk = previousMap?.chunks.find((candidate) => candidate.id === chunk.id);

    if (!existingVisual) {
      this.recreateChunkVisual(chunk, nextWaterLevel);
      return;
    }

    existingVisual.updatePosition(chunk);

    if (!previousChunk || !chunkTopologyEqual(previousChunk, chunk)) {
      existingVisual.dispose();
      this.recreateChunkVisual(chunk, nextWaterLevel);
      return;
    }

    this.updateExistingVisual(existingVisual, chunk, previousChunk, {
      nextWaterLevel,
      previousWaterLevel: previousMap?.waterLevel,
    });
  }

  private recreateChunkVisual(chunk: TerrainChunkDTO, waterLevel: number): void {
    const visual = new TerrainChunkVisual({
      core: this.core,
      scene: this.scene,
      chunk,
      waterLevel,
      terrainMaterial: this.terrainMaterial,
      waterMaterial: this.waterMaterial,
      options: this.options,
    });
    this.chunkVisuals.set(chunk.id, visual);
  }

  private updateExistingVisual(
    visual: TerrainChunkVisual,
    chunk: TerrainChunkDTO,
    previousChunk: TerrainChunkDTO,
    waterLevels: { nextWaterLevel: number; previousWaterLevel?: number }
  ): void {
    const heightsChanged = !areMatricesEqual(previousChunk.heights, chunk.heights);
    const waterChanged = !areMatricesEqual(previousChunk.water, chunk.water);
    const surfaceChanged = !areMatricesEqual(
      previousChunk.surface,
      chunk.surface,
      0,
      getChunkResolution(chunk)
    );
    const waterLevelChanged =
      waterLevels.previousWaterLevel !== undefined &&
      waterLevels.previousWaterLevel !== waterLevels.nextWaterLevel;

    if (!heightsChanged && !waterChanged && !surfaceChanged) {
      if (waterLevelChanged) {
        visual.updateWaterLevel(waterLevels.nextWaterLevel);
      }
      return;
    }

    if (!this.options.dynamicTerrain || this.options.flatShaded) {
      visual.dispose();
      this.recreateChunkVisual(chunk, waterLevels.nextWaterLevel);
      return;
    }

    if (heightsChanged) {
      visual.applyHeights(chunk);
    }
    if (surfaceChanged) {
      visual.applySurfaceColors(chunk);
    }
    if (waterChanged) {
      visual.syncWaterMeshes(chunk, waterLevels.nextWaterLevel);
    } else if (waterLevelChanged) {
      visual.updateWaterLevel(waterLevels.nextWaterLevel);
    }
  }

  private refreshMeshLists(): void {
    const visuals = Array.from(this.chunkVisuals.values());
    this.terrainMeshes = visuals.map((visual) => visual.terrainMesh);
    this.waterMeshes = visuals.flatMap((visual) => visual.waterMeshes);
  }
}
