import {
  BaseTerrainBrush,
  type BrushCellContext,
  type WorldBrushTarget,
} from "./base-terrain-brush";

export type WaterBrushOptions = WorldBrushTarget & {
  value: boolean;
};

/**
 * Sets or clears water mask cells within the circular brush footprint.
 */
export class WaterBrush extends BaseTerrainBrush<WaterBrushOptions> {
  protected override applyToCell(context: BrushCellContext<WaterBrushOptions>): boolean {
    context.chunk.water[context.row][context.column] = context.options.value;
    return true;
  }
}
