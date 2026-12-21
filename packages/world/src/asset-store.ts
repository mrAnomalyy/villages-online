import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { MapAsset } from "@villages/shared";
import { parseMapAsset, TEST_MAP_ID } from "./map";

/**
 * Loads and saves published map assets on disk with lazy directory resolution.
 */
export class MapAssetStore {
  private readonly overrideDirectory?: string;
  private cachedDirectory: string | null = null;

  constructor(assetDirectory?: string) {
    this.overrideDirectory = assetDirectory;
  }

  public getAssetDirectory(): string {
    if (this.overrideDirectory) {
      return this.overrideDirectory;
    }

    if (process.env.VILLAGES_WORLD_ASSETS_DIR) {
      return process.env.VILLAGES_WORLD_ASSETS_DIR;
    }

    if (!this.cachedDirectory) {
      this.cachedDirectory = this.resolveAssetDirectory();
    }

    return this.cachedDirectory;
  }

  public getAssetPath(mapId: string): string {
    return resolve(this.getAssetDirectory(), `${mapId}.json`);
  }

  public load(mapId = TEST_MAP_ID): MapAsset {
    const content = readFileSync(this.getAssetPath(mapId), "utf8");
    return parseMapAsset(JSON.parse(content) as unknown);
  }

  public save(map: MapAsset): MapAsset {
    const parsed = parseMapAsset(map);
    writeFileSync(this.getAssetPath(parsed.mapId), `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
    return parsed;
  }

  private resolveAssetDirectory(): string {
    let currentDirectory = process.cwd();
    while (true) {
      const candidate = resolve(currentDirectory, "packages", "world", "assets");
      if (existsSync(candidate)) {
        return candidate;
      }

      const parentDirectory = dirname(currentDirectory);
      if (parentDirectory === currentDirectory) {
        throw new Error(
          "Unable to locate packages/world/assets from the current working directory."
        );
      }
      currentDirectory = parentDirectory;
    }
  }
}

const defaultStore = new MapAssetStore();

export function getPublishedMapAssetPath(mapId: string): string {
  return defaultStore.getAssetPath(mapId);
}

export function loadPublishedMapAsset(mapId = TEST_MAP_ID): MapAsset {
  return defaultStore.load(mapId);
}

export function savePublishedMapAsset(map: MapAsset): MapAsset {
  return defaultStore.save(map);
}
