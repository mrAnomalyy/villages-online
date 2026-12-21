import type { MapAsset, SurfaceMaterialId, TerrainChunkDTO } from "@villages/shared";
import { BiomeRegistry } from "./biomes/biome-registry";
import {
  BIOME_PRESETS,
  DEFAULT_PROCEDURAL_OPTIONS,
  smoothstep,
  type BiomeConfig,
  type BiomeElevationContext,
  type BiomePreset,
  type BiomeStrategy,
  type BiomeType,
  type HeightComputeResult,
  type HeightSampleContext,
  type NoiseAlgorithm,
  type ProceduralGenOptions,
  type ProceduralGeneratorConfig,
  type ProceduralMapOptions,
  type SampleChunkGridParams,
  type SampledChunkGrid,
} from "./biomes/biome-types";
import type { Noise2D } from "./noise/noise-2d";
import { NoiseSampler, type FbmOptions, type RidgedFbmOptions } from "./noise/noise-sampler";
import { PerlinNoise2D } from "./noise/perlin-noise";
import { createMulberry32, hashSeed, SeededRandom } from "./noise/seeded-random";
import { SimplexNoise2D } from "./noise/simplex-noise";
import {
  ProceduralWorldGenerator,
  type ProceduralGeneratorDeps,
} from "./procedural-world-generator";
import { SurfaceClassifier } from "./surface-classifier";

export {
  BIOME_PRESETS,
  BiomeRegistry,
  createMulberry32,
  DEFAULT_PROCEDURAL_OPTIONS,
  hashSeed,
  NoiseSampler,
  PerlinNoise2D,
  ProceduralWorldGenerator,
  SeededRandom,
  SimplexNoise2D,
  smoothstep,
  SurfaceClassifier,
};

export type {
  BiomeConfig,
  BiomeElevationContext,
  BiomePreset,
  BiomeStrategy,
  BiomeType,
  FbmOptions,
  HeightComputeResult,
  HeightSampleContext,
  Noise2D,
  NoiseAlgorithm,
  ProceduralGenOptions,
  ProceduralGeneratorConfig,
  ProceduralGeneratorDeps,
  ProceduralMapOptions,
  RidgedFbmOptions,
  SampleChunkGridParams,
  SampledChunkGrid,
};

const defaultNoiseSampler = new NoiseSampler();
const defaultSurfaceClassifier = new SurfaceClassifier();

export function createNoise2D(
  algorithm: NoiseAlgorithm = "simplex",
  seed: number | string = 1337
): Noise2D {
  return defaultNoiseSampler.createNoise(algorithm, seed);
}

export function sampleFbm2D(
  noise: Noise2D,
  x: number,
  y: number,
  ...rest: [octaves?: number, persistence?: number, lacunarity?: number]
): number {
  const [octaves, persistence, lacunarity] = rest;
  return defaultNoiseSampler.fbm(noise, x, y, { octaves, persistence, lacunarity });
}

export function sampleRidgedNoise2D(
  noise: Noise2D,
  x: number,
  y: number,
  ...rest: [octaves?: number, lacunarity?: number, gain?: number]
): number {
  const [octaves, lacunarity, gain] = rest;
  return defaultNoiseSampler.ridgedFbm(noise, x, y, { octaves, lacunarity, gain });
}

export function computeCellSlope(
  heights: number[][],
  row: number,
  col: number,
  sampleStep: number
): number {
  return defaultSurfaceClassifier.computeCellSlope(heights, row, col, sampleStep);
}

export function classifySurfaceMaterial(
  height: number,
  slope: number,
  waterLevel: number
): SurfaceMaterialId {
  return defaultSurfaceClassifier.classifyMaterial(height, slope, waterLevel);
}

export function generateChunkSurface(
  heights: number[][],
  size: number,
  waterLevel: number
): number[][] {
  return defaultSurfaceClassifier.generateChunkSurface(heights, size, waterLevel);
}

export function generateProceduralHeights(
  chunkX: number,
  chunkZ: number,
  resolution: number,
  ...rest: [size: number, options?: ProceduralGenOptions]
): number[][] {
  const [size, options = {}] = rest;
  const generator = new ProceduralWorldGenerator(options);
  return generator.sampleChunkGrid({ chunkX, chunkZ, resolution, size }).heights;
}

export function generateProceduralChunk(
  chunkX: number,
  chunkZ: number,
  options: ProceduralGenOptions = {}
): TerrainChunkDTO {
  return new ProceduralWorldGenerator(options).generateChunk(chunkX, chunkZ);
}

export function generateProceduralMap(options: ProceduralMapOptions = {}): MapAsset {
  const chunkSize = options.chunkSize ?? options.size;
  const chunkResolution = options.chunkResolution ?? options.resolution;
  const generator = new ProceduralWorldGenerator({
    ...options,
    size: chunkSize,
    resolution: chunkResolution,
  });
  return generator.generateMap(options);
}
