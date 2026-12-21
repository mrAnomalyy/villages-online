import type { MapAsset } from "@villages/shared";
import { parseMapAsset } from "@villages/world";
import { loadPublishedMapAsset } from "@villages/world/asset-store";
import { MAX_MAP_ID_LENGTH, MAX_MAP_NAME_LENGTH, MAX_MAP_OWNER_ID_LENGTH } from "../config";
import type { MapRepository, MapSummary } from "../repositories/map-repository";
import { HttpError } from "../utils/http-error";

export class MapService {
  private readonly mapRepository: MapRepository;

  constructor(mapRepository: MapRepository) {
    this.mapRepository = mapRepository;
  }

  public async saveMap(rawBody: unknown): Promise<{ created: boolean; mapId: string }> {
    const bodyObj = this.asRecord(rawBody);
    const map = this.parseAndValidateMapAsset(bodyObj?.map ?? rawBody);
    const ownerId = this.resolveOwnerId(bodyObj);
    const exists = await this.mapRepository.exists(map.mapId);
    await this.mapRepository.upsert(map, ownerId);
    return { created: !exists, mapId: map.mapId };
  }

  public async listMaps(): Promise<MapSummary[]> {
    return this.mapRepository.listSummaries();
  }

  public async getMapById(mapId: string): Promise<MapAsset> {
    const stored = await this.mapRepository.findDataById(mapId);
    if (stored) {
      return stored;
    }

    try {
      return loadPublishedMapAsset(mapId);
    } catch {
      throw new HttpError(404, `Map '${mapId}' not found in database or fallback starter maps.`);
    }
  }

  private asRecord(rawBody: unknown): Record<string, unknown> | undefined {
    return rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : undefined;
  }

  private parseAndValidateMapAsset(rawMap: unknown): MapAsset {
    if (!rawMap || typeof rawMap !== "object") {
      throw new HttpError(400, "Invalid map payload: body must be an object.");
    }

    let map: MapAsset;
    try {
      map = parseMapAsset(rawMap);
    } catch (validationError) {
      throw new HttpError(
        400,
        validationError instanceof Error ? validationError.message : "Invalid MapAsset structure."
      );
    }

    if (map.mapId.length > MAX_MAP_ID_LENGTH) {
      throw new HttpError(400, `mapId exceeds maximum length of ${MAX_MAP_ID_LENGTH} characters.`);
    }
    if (map.name.length > MAX_MAP_NAME_LENGTH) {
      throw new HttpError(400, `name exceeds maximum length of ${MAX_MAP_NAME_LENGTH} characters.`);
    }
    return map;
  }

  private resolveOwnerId(bodyObj: Record<string, unknown> | undefined): string | null {
    const candidateOwner = bodyObj?.ownerId ?? bodyObj?.owner_id;
    return typeof candidateOwner === "string"
      ? candidateOwner.slice(0, MAX_MAP_OWNER_ID_LENGTH)
      : null;
  }
}
