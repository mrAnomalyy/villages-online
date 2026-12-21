import type { MapAsset, MapNpcDefinition, NpcBehavior } from "@villages/shared";
import { CommandHistory, type BiomeType, type EditorTransaction } from "@villages/world";
import { EditorApiClient } from "../lib/editor-api-client";
import type { EditorMode, TerrainPick } from "../tools/editor-tool";
import { ToolRegistry } from "../tools/tool-registry";
import { EditorChunkActions } from "./editor-chunk-actions";
import { EditorMapPersistence } from "./editor-map-persistence";
import { EditorNpcActions, type NpcActionResult } from "./editor-npc-actions";
import {
  buildToolPickContext,
  createInitialEditorSnapshot,
  DEFAULT_MAP_ID,
  deriveEditorSnapshot,
  MAX_UNDO_HISTORY_DEPTH,
  type ChunkGenConfig,
  type EditorModifiers,
  type EditorSnapshot,
  type ProcBrushConfig,
} from "./map-editor-state";

type StoreListener = () => void;

type ActionResultPatch = {
  map?: MapAsset;
  selectedChunkId?: string | null;
  selectedNpcId?: string | null;
  mode?: EditorMode;
  dirty?: boolean;
  transaction?: EditorTransaction;
  status: string;
};

export type MapEditorStoreDeps = {
  apiClient?: EditorApiClient;
  commandHistory?: CommandHistory;
  toolRegistry?: ToolRegistry;
};

/**
 * Central observable editor store compatible with React `useSyncExternalStore`.
 */
export class MapEditorStore {
  public readonly toolRegistry: ToolRegistry;

  private readonly commandHistory: CommandHistory;
  private readonly chunkActions = new EditorChunkActions();
  private readonly npcActions = new EditorNpcActions();
  private readonly persistence: EditorMapPersistence;
  private readonly listeners = new Set<StoreListener>();
  private snapshot: EditorSnapshot;
  private strokeStartMap: MapAsset | null = null;

  constructor(deps: MapEditorStoreDeps = {}) {
    this.commandHistory = deps.commandHistory ?? new CommandHistory();
    this.toolRegistry = deps.toolRegistry ?? new ToolRegistry();
    this.snapshot = createInitialEditorSnapshot(
      this.commandHistory.createState(MAX_UNDO_HISTORY_DEPTH)
    );
    this.persistence = new EditorMapPersistence(
      deps.apiClient ?? new EditorApiClient(),
      (patch) => this.commit(patch),
      () => this.snapshot,
      () => {
        this.strokeStartMap = null;
        return this.commandHistory.createState(MAX_UNDO_HISTORY_DEPTH);
      }
    );
  }

  public readonly subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public readonly getSnapshot = (): EditorSnapshot => this.snapshot;

  public loadInitialMap(): Promise<void> {
    return this.persistence.loadInitialMap(DEFAULT_MAP_ID);
  }

  public saveMap(action: "save" | "publish"): Promise<void> {
    return this.persistence.saveMap(action);
  }

  public async openCloudMapsModal(): Promise<void> {
    this.commit({ mapsModalOpen: true });
    await this.persistence.refreshCloudMaps();
  }

  public refreshCloudMaps(): Promise<void> {
    return this.persistence.refreshCloudMaps();
  }

  public openCloudMap(mapId: string): Promise<void> {
    return this.persistence.openCloudMap(mapId);
  }

  public saveToCloud(): Promise<void> {
    return this.persistence.saveToCloud();
  }

  public undo(): void {
    this.stepHistory("undo");
  }

  public redo(): void {
    this.stepHistory("redo");
  }

  public readonly startStroke = (): void => {
    this.strokeStartMap = this.snapshot.map;
  };

  public readonly endStroke = (): void => {
    const before = this.strokeStartMap;
    const current = this.snapshot.map;
    this.strokeStartMap = null;
    if (!before || !current) {
      return;
    }

    const tx = this.toolRegistry.get(this.snapshot.mode).buildTransaction({
      before,
      after: current,
      surfaceMaterial: this.snapshot.surfaceMaterial,
      shiftPressed: this.snapshot.modifiers.shiftPressed,
      procBrushBiome: this.snapshot.procBrushConfig.biome,
      effectiveProcBlendMode: this.snapshot.effectiveProcBlendMode,
    });
    if (tx) {
      this.commit({ history: this.pushTx(tx) });
    }
  };

  public readonly applyTerrainPick = (pick: TerrainPick): void => {
    const { map } = this.snapshot;
    if (!map) {
      return;
    }

    const context = buildToolPickContext(this.snapshot, map, pick);
    const result = this.toolRegistry.get(this.snapshot.mode).applyPick(context);
    this.applyActionResult({ ...result, selectedChunkId: pick.chunkId });
  };

  public readonly selectNpcFromCanvas = (npcId: string): void => {
    this.commit({ selectedNpcId: npcId, mode: "npc", status: `Selected NPC ${npcId}.` });
  };

  public expandChunk(dx: number, dz: number): void {
    const { map, selectedChunk, chunkConfig } = this.snapshot;
    if (!map || !selectedChunk) {
      return;
    }
    this.applyActionResult(
      this.chunkActions.expandChunk(map, selectedChunk, chunkConfig, { dx, dz })
    );
  }

  public regenerateSelectedChunk(): void {
    const { map, selectedChunk, chunkConfig } = this.snapshot;
    if (!map || !selectedChunk) {
      return;
    }
    this.applyActionResult(this.chunkActions.regenerateChunk(map, selectedChunk, chunkConfig));
  }

  public removeSelectedChunk(): void {
    const { map, selectedChunkId } = this.snapshot;
    if (!map || !selectedChunkId) {
      return;
    }
    const result = this.chunkActions.removeSelectedChunk(map, selectedChunkId);
    if (result) {
      this.applyActionResult(result);
    }
  }

  public applyGeneratedMap(nextMap: MapAsset, meta: { seed: string; biome: BiomeType }): void {
    this.strokeStartMap = null;
    this.commit({
      map: nextMap,
      history: this.commandHistory.createState(MAX_UNDO_HISTORY_DEPTH),
      selectedChunkId: nextMap.chunks[0]?.id ?? null,
      selectedNpcId: null,
      chunkConfig: { ...this.snapshot.chunkConfig, seed: meta.seed, biome: meta.biome },
      dirty: true,
      generateModalOpen: false,
      status: `Generated ${nextMap.name} (${nextMap.chunks.length} chunks).`,
    });
  }

  public createNpc(): void {
    const { map, selectedChunk } = this.snapshot;
    if (!map) {
      return;
    }
    this.applyActionResult({
      ...this.npcActions.createNpc(map, selectedChunk),
      dirty: true,
      mode: "npc",
    });
  }

  public updateSelectedNpcLabel(label: string): void {
    this.applySelectedNpcAction((map, npc) => this.npcActions.renameNpc(map, npc, label));
  }

  public updateSelectedNpcBehavior(nextType: NpcBehavior["type"]): void {
    this.applySelectedNpcAction((map, npc) => this.npcActions.changeBehavior(map, npc, nextType));
  }

  public updateSelectedNpcWanderRadius(radius: number): void {
    this.applySelectedNpcAction((map, npc) => this.npcActions.setWanderRadius(map, npc, radius));
  }

  public removeSelectedNpcPatrolPoint(index: number): void {
    this.applySelectedNpcAction((map, npc) => this.npcActions.removePatrolPoint(map, npc, index));
  }

  public deleteSelectedNpc(): void {
    this.applySelectedNpcAction((map, npc) => this.npcActions.deleteNpc(map, npc));
  }

  public setMode(mode: EditorMode): void {
    this.commit({ mode });
  }

  public selectNpc(npcId: string): void {
    this.commit({ selectedNpcId: npcId, mode: "npc" });
  }

  public setBrushSettings(
    patch: Partial<
      Pick<
        EditorSnapshot,
        | "brushRadius"
        | "brushIntensity"
        | "terrainDelta"
        | "paintWaterValue"
        | "npcClickMode"
        | "surfaceMaterial"
        | "surfaceOpacity"
        | "surfaceHardness"
      >
    >
  ): void {
    this.commit(patch);
  }

  public setChunkConfig(patch: Partial<ChunkGenConfig>): void {
    this.commit({ chunkConfig: { ...this.snapshot.chunkConfig, ...patch } });
  }

  public setProcBrushConfig(patch: Partial<ProcBrushConfig>): void {
    this.commit({ procBrushConfig: { ...this.snapshot.procBrushConfig, ...patch } });
  }

  public readonly setCameraHeading = (cameraHeading: number): void => {
    this.commit({ cameraHeading });
  };

  public readonly setSpacePanning = (spacePressed: boolean): void => {
    this.setModifiers({ spacePressed });
  };

  public setModifiers(patch: Partial<EditorModifiers>): void {
    const next = { ...this.snapshot.modifiers, ...patch };
    const prev = this.snapshot.modifiers;
    if (
      next.spacePressed === prev.spacePressed &&
      next.altPressed === prev.altPressed &&
      next.shiftPressed === prev.shiftPressed
    ) {
      return;
    }
    this.commit({ modifiers: next });
  }

  public setUiState(
    patch: Partial<
      Pick<EditorSnapshot, "controlsCollapsed" | "mapsModalOpen" | "generateModalOpen">
    >
  ): void {
    this.commit(patch);
  }

  public toggleControlsCollapsed(): void {
    this.commit({ controlsCollapsed: !this.snapshot.controlsCollapsed });
  }

  private stepHistory(direction: "undo" | "redo"): void {
    const { map, history } = this.snapshot;
    const allowed =
      direction === "undo"
        ? this.commandHistory.canUndo(history)
        : this.commandHistory.canRedo(history);
    if (!map || !allowed) {
      return;
    }
    const result =
      direction === "undo"
        ? this.commandHistory.undo(map, history)
        : this.commandHistory.redo(map, history);
    if (!result) {
      return;
    }
    const label = direction === "undo" ? "Undo" : "Redo";
    this.commit({
      map: result.map,
      history: result.state,
      dirty: true,
      status: `${label}: ${result.transaction.description ?? result.transaction.type}`,
    });
  }

  private applySelectedNpcAction(
    action: (map: MapAsset, npc: MapNpcDefinition) => NpcActionResult
  ): void {
    const { map, selectedNpc } = this.snapshot;
    if (!map || !selectedNpc) {
      return;
    }
    this.applyActionResult({ ...action(map, selectedNpc), dirty: true });
  }

  private applyActionResult(result: ActionResultPatch): void {
    this.commit({
      ...(result.map ? { map: result.map } : {}),
      ...(result.selectedChunkId !== undefined ? { selectedChunkId: result.selectedChunkId } : {}),
      ...(result.selectedNpcId !== undefined ? { selectedNpcId: result.selectedNpcId } : {}),
      ...(result.mode ? { mode: result.mode } : {}),
      ...(result.dirty !== undefined ? { dirty: result.dirty } : {}),
      ...(result.transaction ? { history: this.pushTx(result.transaction) } : {}),
      status: result.status,
    });
  }

  private pushTx(tx: EditorTransaction): EditorSnapshot["history"] {
    return this.commandHistory.push(this.snapshot.history, tx);
  }

  private commit(patch: Partial<EditorSnapshot>): void {
    this.snapshot = deriveEditorSnapshot({ ...this.snapshot, ...patch });
    this.listeners.forEach((listener) => listener());
  }
}
