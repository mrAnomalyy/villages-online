import type { NoiseAlgorithm } from "../biomes/biome-types";
import type { Noise2D } from "./noise-2d";
import { PerlinNoise2D } from "./perlin-noise";
import { SimplexNoise2D } from "./simplex-noise";

export interface FbmOptions {
  octaves?: number;
  persistence?: number;
  lacunarity?: number;
}

export interface RidgedFbmOptions {
  octaves?: number;
  lacunarity?: number;
  gain?: number;
}

/**
 * Factory and fractal sampling helpers (fBm and ridged multifractal) over `Noise2D` instances.
 */
export class NoiseSampler {
  public createNoise(algorithm: NoiseAlgorithm = "simplex", seed: number | string = 1337): Noise2D {
    return algorithm === "perlin" ? new PerlinNoise2D(seed) : new SimplexNoise2D(seed);
  }

  public fbm(noise: Noise2D, x: number, y: number, options: FbmOptions = {}): number {
    const octaves = options.octaves ?? 4;
    const persistence = options.persistence ?? 0.5;
    const lacunarity = options.lacunarity ?? 2.0;

    let total = 0;
    let frequency = 1;
    let amplitude = 1;
    let maxAmplitude = 0;

    for (let i = 0; i < octaves; i += 1) {
      total += noise.noise2D(x * frequency, y * frequency) * amplitude;
      maxAmplitude += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }

    return maxAmplitude > 0 ? total / maxAmplitude : 0;
  }

  public ridgedFbm(noise: Noise2D, x: number, y: number, options: RidgedFbmOptions = {}): number {
    const octaves = options.octaves ?? 5;
    const lacunarity = options.lacunarity ?? 2.0;
    const gain = options.gain ?? 0.5;

    let frequency = 1.0;
    let amplitude = 1.0;
    let total = 0.0;
    let weight = 1.0;
    let maxAmp = 0.0;

    for (let i = 0; i < octaves; i += 1) {
      let signal = noise.noise2D(x * frequency, y * frequency);
      signal = 1.0 - Math.abs(signal);
      signal = signal * signal;
      signal *= weight;
      weight = Math.min(1.0, Math.max(0.0, signal * 2.0));
      total += signal * amplitude;
      maxAmp += amplitude;
      frequency *= lacunarity;
      amplitude *= gain;
    }

    return maxAmp > 0 ? total / maxAmp : 0;
  }
}
