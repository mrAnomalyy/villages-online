import {
  BaseTerrainBrush,
  type BrushCellContext,
  type BrushGridMode,
  type WorldBrushTarget,
} from "./base-terrain-brush";

export type SculptBrushOptions = WorldBrushTarget & {
  delta: number;
  intensity: number;
};

const MIN_SCULPT_RADIUS = 0.8;
const SCULPT_RADIUS_PADDING = 0.6;

/**
 * Raises or lowers terrain vertices using a smooth cosine falloff within the brush radius.
 */
export class SculptBrush extends BaseTerrainBrush<SculptBrushOptions> {
  protected override getEffectiveRadius(options: SculptBrushOptions): number {
    return Math.max(MIN_SCULPT_RADIUS, options.radius + SCULPT_RADIUS_PADDING);
  }

  protected override getGridMode(): BrushGridMode {
    return "vertex";
  }

  protected override applyToCell(context: BrushCellContext<SculptBrushOptions>): boolean {
    const falloff = this.computeCosineFalloff(context.distance, context.effectiveRadius);
    const amount = context.options.delta * context.options.intensity * falloff;
    const current = context.chunk.heights[context.row][context.column];
    context.chunk.heights[context.row][context.column] = Math.max(
      0,
      Number((current + amount).toFixed(2))
    );
    return true;
  }
}
