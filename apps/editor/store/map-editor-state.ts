import {
  SURFACE_MATERIAL_COBBLESTONE,
  type MapAsset,
  type MapNpcDefinition,
  type SurfaceMaterialId,
  type TerrainChunkDTO,
} from "@villages/shared";
import {
  getChunkById,
  type BiomeType,
  type HistoryState,
  type ProceduralBrushBlendMode,
} from "@villages/world";
import type { CloudMapItem } from "../lib/editor-api-client";
import type { EditorMode, TerrainPick, ToolPickContext } from "../tools/editor-tool";

export const DEFAULT_MAP_ID = "starter-valley";
// Caps the undo/redo stack depth to bound client memory usage during long editing sessions.
export const MAX_UNDO_HISTORY_DEPTH = 50;

const CARDINAL_DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const DEGREES_PER_CARDINAL = 45;

export type ChunkGenConfig = {
  source: "flat" | "procedural";
  biome: BiomeType;
  seed: string;
  edgeBlendCells: number;
};

export type ProcBrushConfig = {
  biome: BiomeType;
  blendMode: ProceduralBrushBlendMode;
  radius: number;
  strength: number;
  seed: string;
  worldSpace: boolean;
  updateWater: boolean;
  paintSurface: boolean;
};

export type EditorModifiers = {
  spacePressed: boolean;
  altPressed: boolean;
  shiftPressed: boolean;
};

export type EditorSnapshot = {
  map: MapAsset | null;
  selectedChunkId: string | null;
  selectedNpcId: string | null;
  mode: EditorMode;
  brushRadius: number;
  brushIntensity: number;
  terrainDelta: 1 | -1;
  paintWaterValue: boolean;
  npcClickMode: "move" | "patrol";
  surfaceMaterial: SurfaceMaterialId;
  surfaceOpacity: number;
  surfaceHardness: number;
  modifiers: EditorModifiers;
  status: string;
  dirty: boolean;
  saving: boolean;
  cameraHeading: number;
  controlsCollapsed: boolean;
  mapsModalOpen: boolean;
  generateModalOpen: boolean;
  chunkConfig: ChunkGenConfig;
  procBrushConfig: ProcBrushConfig;
  cloudMaps: CloudMapItem[];
  loadingMaps: boolean;
  mapsError: string | null;
  cloudSaving: boolean;
  history: HistoryState;
  selectedChunk: TerrainChunkDTO | null;
  selectedNpc: MapNpcDefinition | null;
  headingLabel: string;
  effectiveTerrainDelta: 1 | -1;
  effectiveProcBlendMode: ProceduralBrushBlendMode;
  canUndo: boolean;
  canRedo: boolean;
};

function resolveHeadingLabel(cameraHeading: number): string {
  const segment = Math.round(cameraHeading / DEGREES_PER_CARDINAL) % CARDINAL_DIRECTIONS.length;
  return CARDINAL_DIRECTIONS[segment];
}

function resolveEffectiveBlendMode(
  blendMode: ProceduralBrushBlendMode,
  altPressed: boolean
): ProceduralBrushBlendMode {
  if (!altPressed) {
    return blendMode;
  }
  if (blendMode === "add") {
    return "carve";
  }
  if (blendMode === "carve") {
    return "add";
  }
  return blendMode;
}

export function deriveEditorSnapshot(state: EditorSnapshot): EditorSnapshot {
  const selectedChunk =
    state.map && state.selectedChunkId ? getChunkById(state.map, state.selectedChunkId) : null;
  const selectedNpc = state.map?.npcs.find((npc) => npc.id === state.selectedNpcId) ?? null;
  const invertedDelta: 1 | -1 = state.terrainDelta === 1 ? -1 : 1;
  const effectiveTerrainDelta = state.modifiers.altPressed ? invertedDelta : state.terrainDelta;

  return {
    ...state,
    selectedChunk,
    selectedNpc,
    headingLabel: resolveHeadingLabel(state.cameraHeading),
    effectiveTerrainDelta,
    effectiveProcBlendMode: resolveEffectiveBlendMode(
      state.procBrushConfig.blendMode,
      state.modifiers.altPressed
    ),
    canUndo: state.history.undoStack.length > 0,
    canRedo: state.history.redoStack.length > 0,
  };
}

const DEFAULT_CHUNK_CONFIG: ChunkGenConfig = {
  source: "flat",
  biome: "mixed",
  seed: "1337",
  edgeBlendCells: 8,
};

const DEFAULT_PROC_BRUSH_CONFIG: ProcBrushConfig = {
  biome: "hills",
  blendMode: "add",
  radius: 16,
  strength: 0.45,
  seed: "1337",
  worldSpace: true,
  updateWater: true,
  paintSurface: true,
};

export function createInitialEditorSnapshot(initialHistory: HistoryState): EditorSnapshot {
  return deriveEditorSnapshot({
    map: null,
    selectedChunkId: null,
    selectedNpcId: null,
    mode: "chunk",
    brushRadius: 1,
    brushIntensity: 1,
    terrainDelta: 1,
    paintWaterValue: true,
    npcClickMode: "move",
    surfaceMaterial: SURFACE_MATERIAL_COBBLESTONE,
    surfaceOpacity: 1,
    surfaceHardness: 1,
    modifiers: { spacePressed: false, altPressed: false, shiftPressed: false },
    status: "Loading published map...",
    dirty: false,
    saving: false,
    cameraHeading: 0,
    controlsCollapsed: false,
    mapsModalOpen: false,
    generateModalOpen: false,
    chunkConfig: { ...DEFAULT_CHUNK_CONFIG },
    procBrushConfig: { ...DEFAULT_PROC_BRUSH_CONFIG },
    cloudMaps: [],
    loadingMaps: false,
    mapsError: null,
    cloudSaving: false,
    history: initialHistory,
    selectedChunk: null,
    selectedNpc: null,
    headingLabel: "N",
    effectiveTerrainDelta: 1,
    effectiveProcBlendMode: "add",
    canUndo: false,
    canRedo: false,
  });
}

export function buildToolPickContext(
  snapshot: EditorSnapshot,
  map: MapAsset,
  pick: TerrainPick
): ToolPickContext {
  const { procBrushConfig } = snapshot;
  return {
    map,
    pick,
    selectedNpc: snapshot.selectedNpc,
    brushRadius: snapshot.brushRadius,
    brushIntensity: snapshot.brushIntensity,
    effectiveTerrainDelta: snapshot.effectiveTerrainDelta,
    paintWaterValue: snapshot.paintWaterValue,
    surfaceMaterial: snapshot.surfaceMaterial,
    surfaceOpacity: snapshot.surfaceOpacity,
    surfaceHardness: snapshot.surfaceHardness,
    shiftPressed: snapshot.modifiers.shiftPressed,
    procBrushBiome: procBrushConfig.biome,
    effectiveProcBlendMode: snapshot.effectiveProcBlendMode,
    procBrushRadius: procBrushConfig.radius,
    procBrushStrength: procBrushConfig.strength,
    procBrushSeed: procBrushConfig.seed,
    procBrushWorldSpace: procBrushConfig.worldSpace,
    procBrushUpdateWater: procBrushConfig.updateWater,
    procBrushPaintSurface: procBrushConfig.paintSurface,
    npcClickMode: snapshot.npcClickMode,
  };
}
