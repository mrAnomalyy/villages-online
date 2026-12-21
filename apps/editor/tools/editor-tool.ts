import type { MapAsset, MapNpcDefinition, SurfaceMaterialId } from "@villages/shared";
import type { BiomeType, EditorTransaction, ProceduralBrushBlendMode } from "@villages/world";

export type EditorMode = "chunk" | "terrain" | "water" | "surface" | "proc_brush" | "npc";

export type EditorModeItem = {
  mode: EditorMode;
  label: string;
  hotkey: string;
};

export const EDITOR_MODE_ITEMS: readonly EditorModeItem[] = [
  { mode: "chunk", label: "chunk", hotkey: "C" },
  { mode: "terrain", label: "terrain", hotkey: "Q" },
  { mode: "water", label: "water", hotkey: "E" },
  { mode: "surface", label: "surface", hotkey: "R" },
  { mode: "proc_brush", label: "proc brush", hotkey: "B" },
  { mode: "npc", label: "npc", hotkey: "N" },
];

export type TerrainPick = {
  chunkId: string;
  row: number;
  column: number;
  localX: number;
  localZ: number;
  worldX: number;
  worldY: number;
  worldZ: number;
};

export type BrushPreviewStyle = {
  diameter: number;
  diffuseColor: readonly [number, number, number];
  emissiveColor: readonly [number, number, number];
};

export type PreviewStyleContext = {
  brushRadius: number;
  surfaceMaterial: SurfaceMaterialId;
};

export type ToolPickContext = {
  map: MapAsset;
  pick: TerrainPick;
  selectedNpc: MapNpcDefinition | null;
  brushRadius: number;
  brushIntensity: number;
  effectiveTerrainDelta: 1 | -1;
  paintWaterValue: boolean;
  surfaceMaterial: SurfaceMaterialId;
  surfaceOpacity: number;
  surfaceHardness: number;
  shiftPressed: boolean;
  procBrushBiome: BiomeType;
  effectiveProcBlendMode: ProceduralBrushBlendMode;
  procBrushRadius: number;
  procBrushStrength: number;
  procBrushSeed: string;
  procBrushWorldSpace: boolean;
  procBrushUpdateWater: boolean;
  procBrushPaintSurface: boolean;
  npcClickMode: "move" | "patrol";
};

export type ToolPickResult = {
  map?: MapAsset;
  status: string;
  dirty?: boolean;
  selectedNpcId?: string | null;
  transaction?: EditorTransaction;
};

export type TransactionBuildContext = {
  before: MapAsset;
  after: MapAsset;
  surfaceMaterial: SurfaceMaterialId;
  shiftPressed: boolean;
  procBrushBiome: BiomeType;
  effectiveProcBlendMode: ProceduralBrushBlendMode;
};

export interface EditorTool {
  readonly id: EditorMode;
  readonly isBrush: boolean;
  applyPick(context: ToolPickContext): ToolPickResult;
  buildTransaction(context: TransactionBuildContext): EditorTransaction | null;
  getPreviewStyle(context: PreviewStyleContext): BrushPreviewStyle | null;
}
