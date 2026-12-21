import type { Scene } from "@babylonjs/core";
import type { MapAsset } from "@villages/shared";
import type { BabylonCoreModule, TerrainSceneOptions } from "./scene/terrain-chunk-visual";
import { TerrainSceneController, type TerrainSceneBundle } from "./scene/terrain-scene-controller";

export { BabylonViewportController } from "./scene/babylon-viewport-controller";
export type { BabylonViewportOptions } from "./scene/babylon-viewport-controller";
export { isEditableDomElement } from "./scene/dom-utils";
export { SURFACE_MATERIAL_COLORS, areMatricesEqual } from "./scene/matrix-utils";
export { TerrainChunkVisual, chunkTopologyEqual } from "./scene/terrain-chunk-visual";
export type {
  BabylonCoreModule,
  TerrainChunkVisualConfig,
  TerrainSceneOptions,
} from "./scene/terrain-chunk-visual";
export { TerrainSceneController } from "./scene/terrain-scene-controller";
export type { TerrainSceneBundle } from "./scene/terrain-scene-controller";

export function buildTerrainScene(
  core: BabylonCoreModule,
  scene: Scene,
  map: Pick<MapAsset, "chunks" | "waterLevel">,
  options: TerrainSceneOptions = {}
): TerrainSceneBundle {
  return new TerrainSceneController(core, scene, map, options);
}
