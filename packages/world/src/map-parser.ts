import {
  CHUNK_RESOLUTION,
  type MapAsset,
  type MapNpcDefinition,
  type NpcBehavior,
  type TerrainChunkDTO,
  type Vector3Like,
} from "@villages/shared";
import { TerrainChunk } from "./terrain-chunk";
import { WorldMap } from "./world-map";

export const MAP_ASSET_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Validates and parses untrusted JSON payloads into typed `MapAsset` objects.
 */
export class MapAssetParser {
  public parse(value: unknown): MapAsset {
    if (!isRecord(value)) {
      throw new Error("Map asset must be an object.");
    }

    const chunkSize = this.asNumber(value.chunkSize, "chunkSize");
    const chunkResolution = this.resolveChunkResolution(value);
    const chunks = this.parseChunks(value.chunks, chunkSize, chunkResolution);
    this.validateChunkIds(chunks);

    const npcs = this.parseNpcs(value.npcs);
    const version = this.asNumber(value.version, "version");
    if (version !== MAP_ASSET_VERSION) {
      throw new Error(`Unsupported map asset version ${version}.`);
    }

    return {
      version: version as 1,
      mapId: this.asString(value.mapId, "mapId"),
      name: this.asString(value.name, "name"),
      chunkSize,
      chunkResolution,
      waterLevel: this.asNumber(value.waterLevel, "waterLevel"),
      bounds: WorldMap.computeBounds(chunks),
      chunks,
      npcs,
    };
  }

  private resolveChunkResolution(value: Record<string, unknown>): number {
    const firstChunk = Array.isArray(value.chunks) ? value.chunks[0] : undefined;
    const inferred =
      isRecord(firstChunk) && Array.isArray(firstChunk.heights)
        ? firstChunk.heights.length
        : CHUNK_RESOLUTION;

    const resolution =
      value.chunkResolution === undefined
        ? inferred
        : this.asNumber(value.chunkResolution, "chunkResolution");

    if (resolution <= 0 || !Number.isInteger(resolution)) {
      throw new Error("chunkResolution must be a positive integer.");
    }

    return resolution;
  }

  private parseChunks(
    rawChunks: unknown,
    chunkSize: number,
    defaultResolution: number
  ): TerrainChunkDTO[] {
    if (!Array.isArray(rawChunks)) {
      throw new Error("chunks must be an array.");
    }

    const chunks = rawChunks.map((chunk) => this.parseChunk(chunk, chunkSize, defaultResolution));
    if (chunks.length === 0) {
      throw new Error("Map asset must contain at least one chunk.");
    }

    return chunks;
  }

  private validateChunkIds(chunks: TerrainChunkDTO[]): void {
    const chunkIds = new Set<string>();
    for (const chunk of chunks) {
      const expectedId = TerrainChunk.getId(chunk.x, chunk.z);
      if (chunk.id !== expectedId) {
        throw new Error(`Chunk id ${chunk.id} must equal ${expectedId}.`);
      }
      if (chunkIds.has(chunk.id)) {
        throw new Error(`Duplicate chunk id ${chunk.id}.`);
      }
      chunkIds.add(chunk.id);
    }
  }

  private parseChunk(
    value: unknown,
    chunkSize: number,
    defaultResolution: number
  ): TerrainChunkDTO {
    if (!isRecord(value)) {
      throw new Error("chunk must be an object.");
    }

    const x = this.asNumber(value.x, "chunk.x");
    const z = this.asNumber(value.z, "chunk.z");
    const size = this.asNumber(value.size, "chunk.size");
    if (size !== chunkSize) {
      throw new Error(`chunk ${x}:${z} size must match map chunk size ${chunkSize}.`);
    }

    const resolution = this.resolveSingleChunkResolution(value, x, z, defaultResolution);
    const heights = this.parseMatrix(value.heights, resolution, `chunk ${x}:${z} heights`, (e, l) =>
      this.asNumber(e, l)
    );
    const water = this.parseMatrix(value.water, resolution, `chunk ${x}:${z} water`, (e, l) =>
      this.asBoolean(e, l)
    );
    const surface =
      value.surface !== undefined
        ? this.parseMatrix(value.surface, resolution, `chunk ${x}:${z} surface`, (e, l) =>
            this.asNumber(e, l)
          )
        : undefined;

    return {
      id: this.asString(value.id, "chunk.id"),
      x,
      z,
      size,
      resolution,
      heights,
      water,
      ...(surface ? { surface } : {}),
    };
  }

  private resolveSingleChunkResolution(
    value: Record<string, unknown>,
    x: number,
    z: number,
    defaultResolution: number
  ): number {
    const matrixSize = Array.isArray(value.heights) ? value.heights.length : defaultResolution;
    const resolution =
      value.resolution === undefined
        ? matrixSize
        : this.asNumber(value.resolution, "chunk.resolution");

    if (resolution <= 0 || !Number.isInteger(resolution)) {
      throw new Error(`chunk ${x}:${z} resolution must be a positive integer.`);
    }

    return resolution;
  }

  private parseNpcs(rawNpcs: unknown): MapNpcDefinition[] {
    if (!Array.isArray(rawNpcs)) {
      throw new Error("npcs must be an array.");
    }

    return rawNpcs.map((npc) => this.parseNpc(npc));
  }

  private parseNpc(value: unknown): MapNpcDefinition {
    if (!isRecord(value)) {
      throw new Error("npc must be an object.");
    }

    return {
      id: this.asString(value.id, "npc.id"),
      label: this.asString(value.label, "npc.label"),
      position: this.parseVector3(value.position, "npc.position"),
      behavior: this.parseNpcBehavior(value.behavior),
    };
  }

  private parseNpcBehavior(behavior: unknown): NpcBehavior {
    if (!isRecord(behavior)) {
      throw new Error("npc.behavior must be an object.");
    }

    const behaviorType = this.asString(behavior.type, "npc.behavior.type");
    if (behaviorType === "standing") {
      return { type: "standing" };
    }

    if (behaviorType === "patrol") {
      if (!Array.isArray(behavior.points) || behavior.points.length < 2) {
        throw new Error("npc.behavior.points must contain at least two patrol points.");
      }

      return {
        type: "patrol",
        points: behavior.points.map((point, index) =>
          this.parseVector3(point, `npc.behavior.points[${index}]`)
        ),
      };
    }

    if (behaviorType === "wandering") {
      return {
        type: "wandering",
        radius: this.asNumber(behavior.radius, "npc.behavior.radius"),
      };
    }

    throw new Error(`Unsupported npc behavior: ${behaviorType}`);
  }

  private parseVector3(value: unknown, label: string): Vector3Like {
    if (!isRecord(value)) {
      throw new Error(`${label} must be an object.`);
    }

    return {
      x: this.asNumber(value.x, `${label}.x`),
      y: this.asNumber(value.y, `${label}.y`),
      z: this.asNumber(value.z, `${label}.z`),
    };
  }

  private parseMatrix<T extends number | boolean>(
    value: unknown,
    size: number,
    label: string,
    parser: (entry: unknown, entryLabel: string) => T
  ): T[][] {
    if (!Array.isArray(value) || value.length !== size) {
      throw new Error(`${label} must have ${size} rows.`);
    }

    return value.map((row, rowIndex) => {
      if (!Array.isArray(row) || row.length !== size) {
        throw new Error(`${label}[${rowIndex}] must have ${size} columns.`);
      }

      return row.map((entry, columnIndex) =>
        parser(entry, `${label}[${rowIndex}][${columnIndex}]`)
      );
    });
  }

  private asNumber(value: unknown, label: string): number {
    if (typeof value !== "number" || Number.isNaN(value)) {
      throw new Error(`${label} must be a number.`);
    }

    return value;
  }

  private asString(value: unknown, label: string): string {
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`${label} must be a non-empty string.`);
    }

    return value;
  }

  private asBoolean(value: unknown, label: string): boolean {
    if (typeof value !== "boolean") {
      throw new Error(`${label} must be boolean.`);
    }

    return value;
  }
}
