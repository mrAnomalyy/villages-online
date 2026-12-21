import type { EditorApiClient } from "../lib/editor-api-client";
import type { EditorSnapshot } from "./map-editor-state";

type CommitFn = (patch: Partial<EditorSnapshot>) => void;

/**
 * Handles async local/published and cloud map persistence workflows for MapEditorStore.
 */
export class EditorMapPersistence {
  private readonly apiClient: EditorApiClient;
  private readonly commit: CommitFn;
  private readonly getSnapshot: () => EditorSnapshot;
  private readonly resetHistory: () => EditorSnapshot["history"];

  constructor(
    apiClient: EditorApiClient,
    commit: CommitFn,
    getSnapshot: () => EditorSnapshot,
    resetHistory: () => EditorSnapshot["history"]
  ) {
    this.apiClient = apiClient;
    this.commit = commit;
    this.getSnapshot = getSnapshot;
    this.resetHistory = resetHistory;
  }

  public async loadInitialMap(defaultMapId: string): Promise<void> {
    try {
      const loaded = await this.apiClient.loadMap(defaultMapId);
      this.commit({
        map: loaded,
        selectedChunkId: loaded.chunks[0]?.id ?? null,
        selectedNpcId: loaded.npcs[0]?.id ?? null,
        status: `Loaded ${loaded.name}.`,
      });
    } catch (error) {
      this.commit({ status: error instanceof Error ? error.message : "Map load failed." });
    }
  }

  public async saveMap(action: "save" | "publish"): Promise<void> {
    const { map } = this.getSnapshot();
    if (!map) {
      return;
    }
    this.commit({ saving: true });
    try {
      const response = await this.apiClient.saveMap(map, action);
      this.commit({
        map: response.map,
        dirty: false,
        saving: false,
        status:
          action === "publish"
            ? "Published map asset. Restart realms to apply."
            : "Saved map asset.",
      });
    } catch (error) {
      this.commit({
        saving: false,
        status: error instanceof Error ? error.message : "Map save failed.",
      });
    }
  }

  public async refreshCloudMaps(): Promise<void> {
    this.commit({ loadingMaps: true, mapsError: null });
    try {
      const cloudMaps = await this.apiClient.listCloudMaps();
      this.commit({ cloudMaps, loadingMaps: false });
    } catch (err) {
      this.commit({
        loadingMaps: false,
        mapsError: err instanceof Error ? err.message : "Failed to load cloud maps.",
      });
    }
  }

  public async openCloudMap(mapId: string): Promise<void> {
    try {
      this.commit({ status: `Loading map ${mapId}...` });
      const loaded = await this.apiClient.loadMap(mapId);
      this.commit({
        map: loaded,
        history: this.resetHistory(),
        selectedChunkId: loaded.chunks[0]?.id ?? null,
        selectedNpcId: loaded.npcs[0]?.id ?? null,
        dirty: false,
        mapsModalOpen: false,
        status: `Loaded ${loaded.name} (${mapId}).`,
      });
    } catch (err) {
      this.commit({ mapsError: err instanceof Error ? err.message : "Failed to open map." });
    }
  }

  public async saveToCloud(): Promise<void> {
    const { map } = this.getSnapshot();
    if (!map) {
      return;
    }
    this.commit({ cloudSaving: true, status: "Saving map to cloud..." });
    try {
      await this.apiClient.saveCloudMap(map);
      this.commit({ dirty: false, status: `Saved ${map.name} to cloud.` });
      const cloudMaps = await this.apiClient.listCloudMaps();
      this.commit({ cloudMaps, cloudSaving: false });
    } catch (err) {
      this.commit({
        cloudSaving: false,
        mapsError: err instanceof Error ? err.message : "Cloud save failed.",
      });
    }
  }
}
