import { SURFACE_MATERIAL_GRASS, type MapAsset, type TerrainChunkDTO } from "@villages/shared";
import {
  BIOME_PRESETS,
  DEFAULT_PROCEDURAL_OPTIONS,
  ProceduralWorldGenerator,
  classifySurfaceMaterial,
  computeCellSlope,
  type BiomeType,
} from "../generator";
import { getChunkResolution, getChunkSampleStep } from "../map";
import {
  BaseTerrainBrush,
  type BrushCellContext,
  type BrushGridMode,
  type WorldBrushTarget,
} from "./base-terrain-brush";

export type ProceduralBrushBlendMode = "add" | "carve" | "blend" | "max";

export type ProceduralBrushTarget = WorldBrushTarget & {
  biome: BiomeType;
  seed: number | string;
  blendMode: ProceduralBrushBlendMode;
  strength: number;
  worldSpace?: boolean;
  updateWater?: boolean;
  paintSurface?: boolean;
};

type ProceduralStrokeState = {
  generator: ProceduralWorldGenerator;
  biomeBase: number;
  strength: number;
};

type BlendHandler = (
  currentHeight: number,
  generatedHeight: number,
  biomeBase: number,
  influence: number
) => number;

const BLEND_MODE_HANDLERS: Record<ProceduralBrushBlendMode, BlendHandler> = {
  add: (current, generated, biomeBase, influence) =>
    current + Math.max(0, generated - biomeBase) * influence,
  carve: (current, generated, biomeBase, influence) =>
    current - Math.max(0, generated - biomeBase) * influence,
  blend: (current, generated, _biomeBase, influence) => {
    const mix = Math.max(0, Math.min(1, influence));
    return current + (generated - current) * mix;
  },
  max: (current, generated, _biomeBase, influence) => {
    const mix = Math.max(0, Math.min(1, influence));
    return Math.max(current, current + (generated - current) * mix);
  },
};

/**
 * Stamps or sculpts procedural biome elevation across chunk boundaries, optionally
 * updating water masks and auto-classified surface materials.
 */
export class ProceduralBrush extends BaseTerrainBrush<
  ProceduralBrushTarget,
  ProceduralStrokeState
> {
  protected override shouldApply(options: ProceduralBrushTarget): boolean {
    return Math.max(0, options.strength) > 0;
  }

  protected override getGridMode(): BrushGridMode {
    return "vertex";
  }

  protected override createStrokeState(
    map: MapAsset,
    options: ProceduralBrushTarget
  ): ProceduralStrokeState {
    const generator = new ProceduralWorldGenerator({
      biome: options.biome,
      seed: options.seed,
      waterLevel: map.waterLevel,
    });
    const biomeBase =
      BIOME_PRESETS[options.biome]?.baseHeight ?? DEFAULT_PROCEDURAL_OPTIONS.baseHeight;
    return {
      generator,
      biomeBase,
      strength: Math.max(0, options.strength),
    };
  }

  protected override applyToCell(
    context: BrushCellContext<ProceduralBrushTarget, ProceduralStrokeState>
  ): boolean {
    const falloff = this.computeSmoothFalloff(context.distance, context.effectiveRadius);
    if (falloff <= 0) {
      return false;
    }

    const { options, state, chunk, row, column, worldX, worldZ } = context;
    const sampleX = options.worldSpace ? worldX : worldX - options.worldX;
    const sampleZ = options.worldSpace ? worldZ : worldZ - options.worldZ;
    const generatedHeight = state.generator.computeHeight(
      sampleX,
      sampleZ,
      chunk.x,
      chunk.z
    ).height;
    const blend = BLEND_MODE_HANDLERS[options.blendMode];

    chunk.heights[row][column] = blend(
      chunk.heights[row][column],
      generatedHeight,
      state.biomeBase,
      falloff * state.strength
    );
    return true;
  }

  protected override finalizeChunk(
    chunk: TerrainChunkDTO,
    map: MapAsset,
    options: ProceduralBrushTarget,
    modifiedCells: Array<{ row: number; column: number }>
  ): void {
    if (modifiedCells.length === 0) {
      return;
    }
    if (options.updateWater) {
      for (const { row, column } of modifiedCells) {
        chunk.water[row][column] = chunk.heights[row][column] <= map.waterLevel;
      }
    }
    if (options.paintSurface) {
      this.paintModifiedSurfaceCells(chunk, map.waterLevel, modifiedCells);
    }
  }

  private paintModifiedSurfaceCells(
    chunk: TerrainChunkDTO,
    waterLevel: number,
    modifiedCells: Array<{ row: number; column: number }>
  ): void {
    const resolution = getChunkResolution(chunk);
    const sampleStep = getChunkSampleStep(chunk);
    if (!chunk.surface) {
      chunk.surface = Array.from({ length: resolution }, () =>
        Array.from({ length: resolution }, () => SURFACE_MATERIAL_GRASS)
      );
    }
    for (const { row, column } of modifiedCells) {
      const slope = computeCellSlope(chunk.heights, row, column, sampleStep);
      chunk.surface[row][column] = classifySurfaceMaterial(
        chunk.heights[row][column],
        slope,
        waterLevel
      );
    }
  }
}
