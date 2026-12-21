import {
  CHUNK_RESOLUTION,
  CHUNK_SIZE,
  type MapBounds,
  type MapNpcDefinition,
  type WaterMask,
} from "@villages/shared";
import type { Noise2D } from "../noise/noise-2d";
import type { NoiseSampler } from "../noise/noise-sampler";

export type NoiseAlgorithm = "simplex" | "perlin";

export type BiomeType =
  | "plains"
  | "hills"
  | "mountains"
  | "plateau"
  | "mesa"
  | "valley"
  | "river"
  | "mixed";

export interface HeightSampleContext {
  worldX: number;
  worldZ: number;
  chunkX: number;
  chunkZ: number;
  normalizedNoise: number;
  rawNoise: number;
  biome: BiomeType;
}

export interface BiomePreset {
  biome: BiomeType;
  scale?: number;
  octaves?: number;
  persistence?: number;
  lacunarity?: number;
  baseHeight?: number;
  heightScale?: number;
  carveRivers?: boolean;
  riverFrequency?: number;
  riverWidth?: number;
  riverDepth?: number;
}

export type BiomeConfig = BiomePreset;

export interface ProceduralGeneratorConfig {
  seed?: number | string;
  algorithm?: NoiseAlgorithm;
  biome?: BiomeType;
  scale?: number;
  octaves?: number;
  persistence?: number;
  lacunarity?: number;
  baseHeight?: number;
  heightScale?: number;
  waterLevel?: number;
  carveRivers?: boolean;
  riverFrequency?: number;
  riverWidth?: number;
  riverDepth?: number;
  size?: number;
  resolution?: number;
  paintSurfaceMaterials?: boolean;
  heightModifier?: (height: number, context: HeightSampleContext) => number;
}

export type ProceduralGenOptions = ProceduralGeneratorConfig;

export interface ProceduralMapOptions extends ProceduralGeneratorConfig {
  mapId?: string;
  name?: string;
  chunkSize?: number;
  chunkResolution?: number;
  waterLevel?: number;
  bounds?: MapBounds;
  minChunkX?: number;
  maxChunkX?: number;
  minChunkZ?: number;
  maxChunkZ?: number;
  chunkCountX?: number;
  chunkCountZ?: number;
  chunks?: Array<{ x: number; z: number }>;
  npcs?: MapNpcDefinition[];
}

export interface BiomeElevationContext {
  worldX: number;
  worldZ: number;
  rawNoise: number;
  normalizedNoise: number;
  scale: number;
  lacunarity: number;
  baseHeight: number;
  heightScale: number;
  continentalNoise: Noise2D;
  mountainCragNoise: Noise2D;
  noiseSampler: NoiseSampler;
}

export interface BiomeStrategy {
  readonly type: BiomeType;
  computeElevation(context: BiomeElevationContext): number;
}

export interface SampleChunkGridParams {
  chunkX: number;
  chunkZ: number;
  size: number;
  resolution: number;
  waterLevel?: number;
  paintSurfaceMaterials?: boolean;
}

export interface SampledChunkGrid {
  heights: number[][];
  water: WaterMask;
  surface?: number[][];
}

export interface HeightComputeResult {
  height: number;
  rawNoise: number;
  normalizedNoise: number;
  biome: BiomeType;
}

export const BIOME_PRESETS: Record<BiomeType, BiomePreset> = {
  plains: {
    biome: "plains",
    scale: 0.007,
    octaves: 3,
    persistence: 0.35,
    lacunarity: 2.0,
    baseHeight: 2.0,
    heightScale: 4.0,
    carveRivers: false,
  },
  hills: {
    biome: "hills",
    scale: 0.012,
    octaves: 4,
    persistence: 0.5,
    lacunarity: 2.0,
    baseHeight: 4.0,
    heightScale: 14.0,
    carveRivers: false,
  },
  mountains: {
    biome: "mountains",
    scale: 0.01,
    octaves: 5,
    persistence: 0.55,
    lacunarity: 2.2,
    baseHeight: 6.0,
    heightScale: 38.0,
    carveRivers: false,
  },
  plateau: {
    biome: "plateau",
    scale: 0.009,
    octaves: 4,
    persistence: 0.45,
    lacunarity: 2.0,
    baseHeight: 4.5,
    heightScale: 20.0,
    carveRivers: false,
  },
  mesa: {
    biome: "mesa",
    scale: 0.009,
    octaves: 4,
    persistence: 0.45,
    lacunarity: 2.0,
    baseHeight: 4.5,
    heightScale: 20.0,
    carveRivers: false,
  },
  valley: {
    biome: "valley",
    scale: 0.008,
    octaves: 4,
    persistence: 0.4,
    lacunarity: 2.0,
    baseHeight: -0.5,
    heightScale: 9.0,
    carveRivers: false,
  },
  river: {
    biome: "river",
    scale: 0.01,
    octaves: 4,
    persistence: 0.5,
    lacunarity: 2.0,
    baseHeight: 2.5,
    heightScale: 8.0,
    carveRivers: true,
    riverFrequency: 0.004,
    riverWidth: 0.07,
    riverDepth: 1.2,
  },
  mixed: {
    biome: "mixed",
    scale: 0.01,
    octaves: 4,
    persistence: 0.5,
    lacunarity: 2.0,
    baseHeight: 2.0,
    heightScale: 24.0,
    carveRivers: true,
    riverFrequency: 0.004,
    riverWidth: 0.07,
    riverDepth: 1.2,
  },
};

export const DEFAULT_PROCEDURAL_OPTIONS: Required<
  Omit<ProceduralGeneratorConfig, "heightModifier" | "seed">
> & { seed: number | string } = {
  seed: 1337,
  algorithm: "simplex",
  biome: "mixed",
  scale: 0.01,
  octaves: 4,
  persistence: 0.5,
  lacunarity: 2.0,
  baseHeight: 2.0,
  heightScale: 24.0,
  waterLevel: 0.6,
  carveRivers: true,
  riverFrequency: 0.004,
  riverWidth: 0.07,
  riverDepth: 1.2,
  size: CHUNK_SIZE,
  resolution: CHUNK_RESOLUTION,
  paintSurfaceMaterials: true,
};

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function terraceElevation(u: number, levels = 4, flatFraction = 0.65): number {
  const v = Math.max(0, Math.min(1, u)) * levels;
  const k = Math.floor(v);
  const f = v - k;
  let s = 0;
  if (f > flatFraction) {
    const t = (f - flatFraction) / (1 - flatFraction);
    s = t * t * (3 - 2 * t);
  }
  return (k + s) / levels;
}
