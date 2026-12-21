import type { MapAsset } from "@villages/shared";

export type CloudMapItem = {
  id: string;
  name: string;
  owner_id: string | null;
  chunk_count?: number;
  chunkCount?: number;
  updated_at: string | Date;
};

export type SaveLocalMapResponse = {
  action: string;
  map: MapAsset;
};

export type SaveCloudMapResponse = {
  success: boolean;
  mapId: string;
};

type ApiErrorBody = {
  message?: string;
  error?: string;
};

/**
 * Typed HTTP client for editor local and cloud map CRUD operations.
 */
export class EditorApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl = "/api/maps") {
    this.baseUrl = baseUrl;
  }

  public async loadMap(mapId: string): Promise<MapAsset> {
    return this.readJson<MapAsset>(`${this.baseUrl}/${mapId}`);
  }

  public async saveMap(map: MapAsset, action: "save" | "publish"): Promise<SaveLocalMapResponse> {
    return this.readJson<SaveLocalMapResponse>(`${this.baseUrl}/${map.mapId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ map, action }),
    });
  }

  public async listCloudMaps(): Promise<CloudMapItem[]> {
    return this.readJson<CloudMapItem[]>(this.baseUrl);
  }

  public async saveCloudMap(map: MapAsset): Promise<SaveCloudMapResponse> {
    return this.readJson<SaveCloudMapResponse>(this.baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ map }),
    });
  }

  private async readJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
    const response = await fetch(input, init);
    const body = (await response.json()) as T & ApiErrorBody;
    if (!response.ok) {
      throw new Error(body.message ?? body.error ?? "Request failed.");
    }
    return body;
  }
}
