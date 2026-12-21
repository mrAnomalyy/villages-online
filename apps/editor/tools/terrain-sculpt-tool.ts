import { diffMapHeights, sculptTerrain, type EditorTransaction } from "@villages/world";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

const PREVIEW_DIFFUSE: readonly [number, number, number] = [0.53, 0.92, 0.94];
const PREVIEW_EMISSIVE: readonly [number, number, number] = [0.14, 0.32, 0.35];

/**
 * Raises or lowers terrain vertices within the configured brush radius.
 */
export class TerrainSculptTool implements EditorTool {
  public readonly id = "terrain" as const;
  public readonly isBrush = true;

  public applyPick(context: ToolPickContext): ToolPickResult {
    const { pick } = context;
    const nextMap = sculptTerrain(context.map, {
      worldX: pick.worldX,
      worldZ: pick.worldZ,
      radius: context.brushRadius,
      intensity: context.brushIntensity,
      delta: context.effectiveTerrainDelta,
    });
    const verb = context.effectiveTerrainDelta > 0 ? "Raised" : "Lowered";

    return {
      map: nextMap,
      dirty: true,
      status: `${verb} terrain at ${pick.chunkId}:${pick.column},${pick.row}.`,
    };
  }

  public buildTransaction(context: TransactionBuildContext): EditorTransaction | null {
    const changes = diffMapHeights(context.before, context.after);
    if (changes.length === 0) {
      return null;
    }

    const totalVertices = changes.reduce((sum, change) => sum + change.cells.length, 0);
    return {
      type: "sculpt_terrain",
      changes,
      description: `Sculpt terrain (${totalVertices} vertices)`,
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
