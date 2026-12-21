import { SURFACE_MATERIAL_GRASS } from "@villages/shared";
import {
  diffMapSurface,
  paintSurface,
  SURFACE_MATERIAL_COLORS,
  type EditorTransaction,
} from "@villages/world";
import { getSurfaceMaterialName } from "../lib/surface-utils";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

const EMISSIVE_MULTIPLIER = 0.3;

/**
 * Paints discrete surface material IDs onto terrain cells, using grass when Shift is held.
 */
export class SurfacePaintTool implements EditorTool {
  public readonly id = "surface" as const;
  public readonly isBrush = true;

  public applyPick(context: ToolPickContext): ToolPickResult {
    const { pick } = context;
    const targetMaterial = context.shiftPressed ? SURFACE_MATERIAL_GRASS : context.surfaceMaterial;
    const nextMap = paintSurface(context.map, {
      worldX: pick.worldX,
      worldZ: pick.worldZ,
      radius: context.brushRadius,
      materialId: targetMaterial,
      opacity: context.surfaceOpacity,
      hardness: context.surfaceHardness,
    });

    return {
      map: nextMap,
      dirty: true,
      status: `Painted ${getSurfaceMaterialName(targetMaterial)} at ${pick.chunkId}:${pick.column},${pick.row}.`,
    };
  }

  public buildTransaction(context: TransactionBuildContext): EditorTransaction | null {
    const changes = diffMapSurface(context.before, context.after);
    if (changes.length === 0) {
      return null;
    }

    const totalCells = changes.reduce((sum, change) => sum + change.cells.length, 0);
    const targetMaterial = context.shiftPressed ? SURFACE_MATERIAL_GRASS : context.surfaceMaterial;
    return {
      type: "paint_surface",
      changes,
      description: `Paint ${getSurfaceMaterialName(targetMaterial)} (${totalCells} cells)`,
    };
  }

  public getPreviewStyle(context: PreviewStyleContext): BrushPreviewStyle {
    const rgb =
      SURFACE_MATERIAL_COLORS[context.surfaceMaterial] ??
      SURFACE_MATERIAL_COLORS[SURFACE_MATERIAL_GRASS];

    return {
      diameter: Math.max(1, context.brushRadius * 2 + 1),
      diffuseColor: [rgb[0], rgb[1], rgb[2]],
      emissiveColor: [
        rgb[0] * EMISSIVE_MULTIPLIER,
        rgb[1] * EMISSIVE_MULTIPLIER,
        rgb[2] * EMISSIVE_MULTIPLIER,
      ],
    };
  }
}
