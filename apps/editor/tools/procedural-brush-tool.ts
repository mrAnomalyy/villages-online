import {
  applyProceduralBrush,
  diffMapHeights,
  diffMapSurface,
  diffMapWater,
  type EditorTransaction,
} from "@villages/world";
import { parseProceduralSeed } from "../lib/seed-utils";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

const PREVIEW_DIFFUSE: readonly [number, number, number] = [0.72, 0.42, 0.96];
const PREVIEW_EMISSIVE: readonly [number, number, number] = [0.28, 0.14, 0.42];

/**
 * Stamps or carves procedural biome relief across chunk boundaries.
 */
export class ProceduralBrushTool implements EditorTool {
  public readonly id = "proc_brush" as const;
  public readonly isBrush = true;

  public applyPick(context: ToolPickContext): ToolPickResult {
    const { pick } = context;
    const nextMap = applyProceduralBrush(context.map, {
      worldX: pick.worldX,
      worldZ: pick.worldZ,
      radius: context.procBrushRadius,
      biome: context.procBrushBiome,
      seed: parseProceduralSeed(context.procBrushSeed),
      blendMode: context.effectiveProcBlendMode,
      strength: context.procBrushStrength,
      worldSpace: context.procBrushWorldSpace,
      updateWater: context.procBrushUpdateWater,
      paintSurface: context.procBrushPaintSurface,
    });

    return {
      map: nextMap,
      dirty: true,
      status: `Applied ${context.procBrushBiome} brush (${context.effectiveProcBlendMode}) at ${pick.worldX.toFixed(1)}, ${pick.worldZ.toFixed(1)}.`,
    };
  }

  public buildTransaction(context: TransactionBuildContext): EditorTransaction | null {
    const heightChanges = diffMapHeights(context.before, context.after);
    const waterChanges = diffMapWater(context.before, context.after);
    const surfaceChanges = diffMapSurface(context.before, context.after);

    if (heightChanges.length === 0 && waterChanges.length === 0 && surfaceChanges.length === 0) {
      return null;
    }

    return {
      type: "procedural_brush",
      heightChanges,
      waterChanges,
      surfaceChanges,
      description: `Procedural brush (${context.procBrushBiome}, ${context.effectiveProcBlendMode})`,
    };
  }

  public getPreviewStyle(context: PreviewStyleContext): BrushPreviewStyle {
    return {
      diameter: Math.max(1, context.brushRadius * 2),
      diffuseColor: PREVIEW_DIFFUSE,
      emissiveColor: PREVIEW_EMISSIVE,
    };
  }
}
