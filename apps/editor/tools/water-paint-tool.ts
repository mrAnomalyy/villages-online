import { diffMapWater, paintWater, type EditorTransaction } from "@villages/world";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

const PREVIEW_DIFFUSE: readonly [number, number, number] = [0.25, 0.48, 0.86];
const PREVIEW_EMISSIVE: readonly [number, number, number] = [0.08, 0.16, 0.34];

/**
 * Paints or clears water cells within the configured brush radius.
 */
export class WaterPaintTool implements EditorTool {
  public readonly id = "water" as const;
  public readonly isBrush = true;

  public applyPick(context: ToolPickContext): ToolPickResult {
    const { pick } = context;
    const nextMap = paintWater(context.map, {
      worldX: pick.worldX,
      worldZ: pick.worldZ,
      radius: context.brushRadius,
      value: context.paintWaterValue,
    });
    const verb = context.paintWaterValue ? "Painted" : "Cleared";

    return {
      map: nextMap,
      dirty: true,
      status: `${verb} water at ${pick.chunkId}:${pick.column},${pick.row}.`,
    };
  }

  public buildTransaction(context: TransactionBuildContext): EditorTransaction | null {
    const changes = diffMapWater(context.before, context.after);
    if (changes.length === 0) {
      return null;
    }

    const totalCells = changes.reduce((sum, change) => sum + change.cells.length, 0);
    return {
      type: "paint_water",
      changes,
      description: `Paint water (${totalCells} cells)`,
    };
  }

  public getPreviewStyle(context: PreviewStyleContext): BrushPreviewStyle {
    return {
      diameter: Math.max(1, context.brushRadius * 2 + 1),
      diffuseColor: PREVIEW_DIFFUSE,
      emissiveColor: PREVIEW_EMISSIVE,
    };
  }
}
