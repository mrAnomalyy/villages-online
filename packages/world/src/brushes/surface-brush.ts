import { SURFACE_MATERIAL_GRASS, type TerrainChunkDTO } from "@villages/shared";
import { getChunkResolution } from "../map";
import {
  BaseTerrainBrush,
  type BrushCellContext,
  type WorldBrushTarget,
} from "./base-terrain-brush";

export type SurfaceBrushOptions = WorldBrushTarget & {
  materialId: number;
  opacity?: number;
  hardness?: number;
};

const MIN_HARDNESS_DENOMINATOR = 0.01;

/**
 * Paints discrete surface material IDs using probabilistic stippling for soft edges.
 */
export class SurfaceBrush extends BaseTerrainBrush<SurfaceBrushOptions> {
  protected override prepareChunk(chunk: TerrainChunkDTO): void {
    if (chunk.surface) {
      return;
    }
    const resolution = getChunkResolution(chunk);
    chunk.surface = Array.from({ length: resolution }, () =>
      Array.from({ length: resolution }, () => SURFACE_MATERIAL_GRASS)
    );
  }

  protected override applyToCell(context: BrushCellContext<SurfaceBrushOptions>): boolean {
    const opacity = context.options.opacity ?? 1;
    const hardness = context.options.hardness ?? 1;
    if (!this.shouldApplyPaint(context.distance, context.options.radius, opacity, hardness)) {
      return false;
    }
    context.chunk.surface![context.row][context.column] = context.options.materialId;
    return true;
  }

  private computeProbability(
    distance: number,
    radius: number,
    opacity: number,
    hardness: number
  ): number {
    const normalizedDistance = radius > 0 ? distance / radius : 0;
    let falloff = 1;
    if (normalizedDistance > hardness) {
      // Clamp divisor away from 0 when hardness approaches 1 to avoid NaN/Infinity.
      falloff = Math.max(
        0,
        (1 - normalizedDistance) / Math.max(MIN_HARDNESS_DENOMINATOR, 1 - hardness)
      );
    }
    return falloff * opacity;
  }

  private shouldApplyPaint(
    distance: number,
    radius: number,
    opacity: number,
    hardness: number
  ): boolean {
    if (opacity >= 1 && hardness >= 1) {
      return true;
    }
    const probability = this.computeProbability(distance, radius, opacity, hardness);
    return probability >= 1 || Math.random() < probability;
  }
}
