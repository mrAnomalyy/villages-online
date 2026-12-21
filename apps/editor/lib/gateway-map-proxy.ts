import type { MapAsset } from "@villages/shared";
import { loadPublishedMapAsset, savePublishedMapAsset } from "@villages/world/asset-store";

export type CloudMapSummary = {
  id: string;
  name: string;
  owner_id: string | null;
  chunk_count?: number;
  chunkCount?: number;
  updated_at: string;
};

export type CloudSaveResult = {
  payload: { success: boolean; mapId: string };
  status: number;
};

export type LocalSaveResult = {
  action: string;
  map: MapAsset;
};

const DEFAULT_GATEWAY_URL = "http://127.0.0.1:4000";
const DEFAULT_FALLBACK_MAP_ID = "starter-valley";
const HTTP_STATUS_OK = 200;

/**
 * Server-side proxy coordinating Gateway map API requests with local asset-store fallbacks.
 */
export class GatewayMapProxy {
  private readonly gatewayUrl: string;

  constructor(gatewayUrl = process.env.INTERNAL_GATEWAY_URL ?? DEFAULT_GATEWAY_URL) {
    this.gatewayUrl = gatewayUrl;
  }

  public async listMaps(): Promise<CloudMapSummary[]> {
    const gatewayMaps = await this.fetchGatewayMaps();
    if (gatewayMaps) {
      return gatewayMaps;
    }

    try {
      const starter = loadPublishedMapAsset(DEFAULT_FALLBACK_MAP_ID);
      return [
        {
          id: starter.mapId,
          name: starter.name,
          owner_id: null,
          chunk_count: starter.chunks.length,
          chunkCount: starter.chunks.length,
          updated_at: new Date().toISOString(),
        },
      ];
    } catch {
      return [];
    }
  }

  public async saveCloudMap(body: { map?: unknown } | MapAsset): Promise<CloudSaveResult> {
    const mapData = this.extractMapData(body);
    const gatewayResult = await this.postGatewayMap(mapData);
    if (gatewayResult) {
      this.trySyncPublishedAsset(mapData);
      return gatewayResult;
    }

    const saved = savePublishedMapAsset(mapData);
    return {
      payload: {
        success: true,
        mapId: saved.mapId,
      },
      status: HTTP_STATUS_OK,
    };
  }

  public async getMap(mapId: string): Promise<MapAsset> {
    try {
      const gatewayRes = await fetch(`${this.gatewayUrl}/api/maps/${mapId}`, {
        cache: "no-store",
      });
      if (gatewayRes.ok) {
        return (await gatewayRes.json()) as MapAsset;
      }
    } catch {
      // Gateway offline, fall back to published asset on disk
    }

    return loadPublishedMapAsset(mapId);
  }

  public saveLocalMap(mapId: string, body: { map: unknown; action?: string }): LocalSaveResult {
    const parsed = savePublishedMapAsset({
      ...(body.map as MapAsset),
      mapId,
    });

    return {
      action: body.action ?? "save",
      map: parsed,
    };
  }

  private async fetchGatewayMaps(): Promise<CloudMapSummary[] | null> {
    try {
      const res = await fetch(`${this.gatewayUrl}/api/maps`, {
        cache: "no-store",
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as CloudMapSummary[];
      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    } catch {
      // Gateway may be offline or starting up; use fallback
    }
    return null;
  }

  private async postGatewayMap(mapData: MapAsset): Promise<CloudSaveResult | null> {
    try {
      const gatewayRes = await fetch(`${this.gatewayUrl}/api/maps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ map: mapData }),
      });
      if (!gatewayRes.ok) {
        return null;
      }
      const payload = (await gatewayRes.json()) as { success: boolean; mapId: string };
      return { payload, status: gatewayRes.status };
    } catch {
      // Gateway unreachable, fall back to disk save
      return null;
    }
  }

  private extractMapData(body: { map?: unknown } | MapAsset): MapAsset {
    if ("map" in body && body.map) {
      return body.map as MapAsset;
    }
    return body as MapAsset;
  }

  private trySyncPublishedAsset(mapData: MapAsset): void {
    try {
      savePublishedMapAsset(mapData);
    } catch {
      // Ignore disk save error if gateway succeeded
    }
  }
}
