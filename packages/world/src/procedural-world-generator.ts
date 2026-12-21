import {
  CHUNK_RESOLUTION,
  CHUNK_SIZE,
  type MapAsset,
  type TerrainChunkDTO,
  type WaterMask,
} from "@villages/shared";
import { BiomeRegistry } from "./biomes/biome-registry";
import {
  DEFAULT_PROCEDURAL_OPTIONS,
  type BiomeElevationContext,
  type BiomeStrategy,
  type HeightComputeResult,
  type ProceduralGenOptions,
  type ProceduralMapOptions,
  type SampleChunkGridParams,
  type SampledChunkGrid,
} from "./biomes/biome-types";
import type { Noise2D } from "./noise/noise-2d";
import { NoiseSampler, type FbmOptions } from "./noise/noise-sampler";
import { SeededRandom } from "./noise/seeded-random";
import { SurfaceClassifier } from "./surface-classifier";
import { TerrainChunk } from "./terrain-chunk";
import { WorldMap } from "./world-map";

const RIVER_SEED_OFFSET = 7919;
const CONTINENTAL_SEED_OFFSET = 15485863;
const CRAG_SEED_OFFSET = 32452843;

export interface ProceduralGeneratorDeps {
  noiseSampler?: NoiseSampler;
  biomeRegistry?: BiomeRegistry;
  surfaceClassifier?: SurfaceClassifier;
}

type ResolvedConfig = Required<Omit<ProceduralGenOptions, "heightModifier" | "seed">> & {
  seed: number | string;
};

function compactDefined<T extends object>(source: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

/**
 * Deterministic multi-octave procedural terrain, river, biome, and map generator.
 */
export class ProceduralWorldGenerator {
  public readonly options: ProceduralGenOptions;
  public readonly baseNoise: Noise2D;
  public readonly riverNoise: Noise2D;
  public readonly continentalNoise: Noise2D;
  public readonly mountainCragNoise: Noise2D;

  private readonly noiseSampler: NoiseSampler;
  private readonly biomeRegistry: BiomeRegistry;
  private readonly surfaceClassifier: SurfaceClassifier;
  private readonly resolvedConfig: ResolvedConfig;
  private readonly baseFbmOptions: FbmOptions;
  private readonly biomeStrategy: BiomeStrategy;
  private readonly elevationContext: BiomeElevationContext;

  constructor(options: ProceduralGenOptions = {}, deps: ProceduralGeneratorDeps = {}) {
    this.options = options;
    this.noiseSampler = deps.noiseSampler ?? new NoiseSampler();
    this.biomeRegistry = deps.biomeRegistry ?? new BiomeRegistry();
    this.surfaceClassifier = deps.surfaceClassifier ?? new SurfaceClassifier();

    const seedInt = SeededRandom.hashSeed(options.seed ?? DEFAULT_PROCEDURAL_OPTIONS.seed);
    const algorithm = options.algorithm ?? DEFAULT_PROCEDURAL_OPTIONS.algorithm;

    this.baseNoise = this.noiseSampler.createNoise(algorithm, seedInt);
    this.riverNoise = this.noiseSampler.createNoise(algorithm, (seedInt + RIVER_SEED_OFFSET) >>> 0);
    this.continentalNoise = this.noiseSampler.createNoise(
      algorithm,
      (seedInt + CONTINENTAL_SEED_OFFSET) >>> 0
    );
    this.mountainCragNoise = this.noiseSampler.createNoise(
      algorithm,
      (seedInt + CRAG_SEED_OFFSET) >>> 0
    );

    this.resolvedConfig = this.buildResolvedConfig();
    this.baseFbmOptions = {
      octaves: this.resolvedConfig.octaves,
      persistence: this.resolvedConfig.persistence,
      lacunarity: this.resolvedConfig.lacunarity,
    };
    this.biomeStrategy = this.biomeRegistry.get(this.resolvedConfig.biome);
    this.elevationContext = {
      worldX: 0,
      worldZ: 0,
      rawNoise: 0,
      normalizedNoise: 0,
      scale: this.resolvedConfig.scale,
      lacunarity: this.resolvedConfig.lacunarity,
      baseHeight: this.resolvedConfig.baseHeight,
      heightScale: this.resolvedConfig.heightScale,
      continentalNoise: this.continentalNoise,
      mountainCragNoise: this.mountainCragNoise,
      noiseSampler: this.noiseSampler,
    };
  }

  public computeHeight(
    worldX: number,
    worldZ: number,
    chunkX: number,
    chunkZ: number
  ): HeightComputeResult {
    const height = this.evaluateElevation(worldX, worldZ, chunkX, chunkZ);
    return {
      height,
      rawNoise: this.elevationContext.rawNoise,
      normalizedNoise: this.elevationContext.normalizedNoise,
      biome: this.resolvedConfig.biome,
    };
  }

  public sampleChunkGrid(params: SampleChunkGridParams): SampledChunkGrid {
    const { chunkX, chunkZ, size, resolution } = params;
    this.validateDimensions(size, resolution, "size", "resolution");

    const waterLevel = params.waterLevel ?? DEFAULT_PROCEDURAL_OPTIONS.waterLevel;
    const step = resolution > 1 ? size / (resolution - 1) : 0;
    const heights: number[][] = new Array(resolution);
    const water: WaterMask = new Array(resolution);

    for (let row = 0; row < resolution; row += 1) {
      const hRow = new Array<number>(resolution);
      const wRow = new Array<boolean>(resolution);
      const worldZ = chunkZ * size + this.resolveGridOffset(row, resolution, size, step);

      for (let col = 0; col < resolution; col += 1) {
        const worldX = chunkX * size + this.resolveGridOffset(col, resolution, size, step);
        const h = this.evaluateElevation(worldX, worldZ, chunkX, chunkZ);
        hRow[col] = h;
        wRow[col] = h <= waterLevel;
      }
      heights[row] = hRow;
      water[row] = wRow;
    }

    const surface = params.paintSurfaceMaterials
      ? this.surfaceClassifier.generateChunkSurface(heights, size, waterLevel)
      : undefined;
    return { heights, water, ...(surface ? { surface } : {}) };
  }

  public generateChunk(chunkX: number, chunkZ: number): TerrainChunkDTO {
    return this.buildChunkDTO({
      chunkX,
      chunkZ,
      size: this.options.size ?? CHUNK_SIZE,
      resolution: this.options.resolution ?? CHUNK_RESOLUTION,
      waterLevel: this.options.waterLevel ?? DEFAULT_PROCEDURAL_OPTIONS.waterLevel,
      paintSurfaceMaterials:
        this.options.paintSurfaceMaterials ?? DEFAULT_PROCEDURAL_OPTIONS.paintSurfaceMaterials,
    });
  }

  public generateMap(options: ProceduralMapOptions = {}): MapAsset {
    const chunkSize = options.chunkSize ?? options.size ?? CHUNK_SIZE;
    const chunkResolution = options.chunkResolution ?? options.resolution ?? CHUNK_RESOLUTION;
    const waterLevel = options.waterLevel ?? DEFAULT_PROCEDURAL_OPTIONS.waterLevel;
    const paintSurfaceMaterials =
      options.paintSurfaceMaterials ?? DEFAULT_PROCEDURAL_OPTIONS.paintSurfaceMaterials;
    this.validateDimensions(chunkSize, chunkResolution, "chunkSize", "chunkResolution");

    const chunks = WorldMap.resolveChunkCoordinates(options).map(({ x, z }) =>
      this.buildChunkDTO({
        chunkX: x,
        chunkZ: z,
        size: chunkSize,
        resolution: chunkResolution,
        waterLevel,
        paintSurfaceMaterials,
      })
    );

    return {
      version: 1,
      mapId: options.mapId ?? "procedural-world",
      name: options.name ?? "Procedural World",
      chunkSize,
      chunkResolution,
      waterLevel,
      bounds: WorldMap.computeBounds(chunks),
      chunks,
      npcs: options.npcs ?? [],
    };
  }

  private evaluateElevation(
    worldX: number,
    worldZ: number,
    chunkX: number,
    chunkZ: number
  ): number {
    const config = this.resolvedConfig;
    const rawNoise = this.noiseSampler.fbm(
      this.baseNoise,
      worldX * config.scale,
      worldZ * config.scale,
      this.baseFbmOptions
    );
    const normalizedNoise = (rawNoise + 1) * 0.5;
    const ctx = this.elevationContext;
    ctx.worldX = worldX;
    ctx.worldZ = worldZ;
    ctx.rawNoise = rawNoise;
    ctx.normalizedNoise = normalizedNoise;

    let height = this.biomeStrategy.computeElevation(ctx);
    if (config.carveRivers) {
      height = this.applyRiverCarving(height, worldX, worldZ, config);
    }
    if (this.options.heightModifier) {
      height = this.options.heightModifier(height, {
        worldX,
        worldZ,
        chunkX,
        chunkZ,
        normalizedNoise,
        rawNoise,
        biome: config.biome,
      });
    }
    return height;
  }

  private buildChunkDTO(params: SampleChunkGridParams): TerrainChunkDTO {
    const grid = this.sampleChunkGrid(params);
    return {
      id: TerrainChunk.getId(params.chunkX, params.chunkZ),
      x: params.chunkX,
      z: params.chunkZ,
      size: params.size,
      resolution: params.resolution,
      ...grid,
    };
  }

  private validateDimensions(
    size: number,
    resolution: number,
    sizeLabel: string,
    resLabel: string
  ): void {
    if (resolution <= 0 || !Number.isInteger(resolution)) {
      throw new Error(`${resLabel} must be a positive integer, received ${resolution}.`);
    }
    if (size <= 0) {
      throw new Error(`${sizeLabel} must be a positive number, received ${size}.`);
    }
  }

  private buildResolvedConfig(): ResolvedConfig {
    const biome = this.options.biome ?? DEFAULT_PROCEDURAL_OPTIONS.biome;
    const preset = this.biomeRegistry.getPreset(biome);
    return {
      ...DEFAULT_PROCEDURAL_OPTIONS,
      ...compactDefined(preset),
      ...compactDefined(this.options),
      biome,
    };
  }

  private applyRiverCarving(
    height: number,
    worldX: number,
    worldZ: number,
    config: ResolvedConfig
  ): number {
    const rNoise = Math.abs(
      this.riverNoise.noise2D(worldX * config.riverFrequency, worldZ * config.riverFrequency)
    );
    if (rNoise >= config.riverWidth) {
      return height;
    }
    const d = rNoise / config.riverWidth;
    const carveFactor = Math.pow(1 - d * d, 2);
    const riverBottom = config.waterLevel - config.riverDepth;
    return height > riverBottom ? height - (height - riverBottom) * carveFactor : height;
  }

  private resolveGridOffset(index: number, resolution: number, size: number, step: number): number {
    if (index === 0) {
      return 0;
    }
    if (index === resolution - 1) {
      return size;
    }
    return index * step;
  }
}
