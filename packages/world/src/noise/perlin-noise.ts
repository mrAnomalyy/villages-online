import type { Noise2D } from "./noise-2d";
import { buildPermutation, SeededRandom } from "./seeded-random";

function perlinGrad2D(hash: number, x: number, y: number): number {
  const h = hash & 7;
  const u = h < 4 ? x : y;
  const v = h < 4 ? y : x;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Deterministic 2D improved Perlin noise generator returning values in `[-1, 1]`.
 */
export class PerlinNoise2D implements Noise2D {
  private readonly perm: Uint8Array;

  constructor(seed: number | string = 1337) {
    this.perm = buildPermutation(SeededRandom.hashSeed(seed));
  }

  public noise2D(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = fade(xf);
    const v = fade(yf);

    const a = (this.perm[X] + Y) & 255;
    const b = (this.perm[(X + 1) & 255] + Y) & 255;

    const g00 = perlinGrad2D(this.perm[a], xf, yf);
    const g10 = perlinGrad2D(this.perm[b], xf - 1, yf);
    const g01 = perlinGrad2D(this.perm[(a + 1) & 255], xf, yf - 1);
    const g11 = perlinGrad2D(this.perm[(b + 1) & 255], xf - 1, yf - 1);

    const x1 = g00 + u * (g10 - g00);
    const x2 = g01 + u * (g11 - g01);
    return x1 + v * (x2 - x1);
  }
}
