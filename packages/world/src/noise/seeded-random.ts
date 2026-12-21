const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const DEFAULT_NUMERIC_SEED = 1337;
const MULBERRY_INCREMENT = 0x6d2b79f5;
const UINT32_MODULO = 4294967296;

/**
 * Deterministic Mulberry32 pseudo-random number generator with FNV-1a / Murmur3 seed hashing.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  public static hashSeed(seed: number | string): number {
    let h =
      typeof seed === "number" ? SeededRandom.hashNumber(seed) : SeededRandom.hashString(seed);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  private static hashNumber(seed: number): number {
    const value = seed | 0;
    return value === 0 ? DEFAULT_NUMERIC_SEED : value;
  }

  private static hashString(seed: string): number {
    let h = FNV_OFFSET_BASIS;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, FNV_PRIME);
    }
    return h;
  }

  public next(): number {
    this.state = (this.state + MULBERRY_INCREMENT) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_MODULO;
  }
}

export function hashSeed(seed: number | string): number {
  return SeededRandom.hashSeed(seed);
}

export function createMulberry32(seed: number): () => number {
  const rng = new SeededRandom(seed);
  return () => rng.next();
}

export function buildPermutation(seed: number): Uint8Array {
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    p[i] = i;
  }

  const rng = new SeededRandom(seed);
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }

  for (let i = 0; i < 512; i += 1) {
    perm[i] = p[i & 255];
  }

  return perm;
}
