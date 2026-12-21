import { BIOME_PRESETS, type BiomeType } from "@villages/world";

export const BIOME_OPTIONS: readonly BiomeType[] = Object.keys(BIOME_PRESETS) as BiomeType[];

export const BIOME_LABELS: Record<BiomeType, string> = {
  plains: "Plains",
  hills: "Hills",
  mountains: "Mountains",
  plateau: "Plateau",
  mesa: "Mesa",
  valley: "Valley",
  river: "River",
  mixed: "Mixed Continents",
};

const DEFAULT_NUMERIC_SEED = 1337;
const RANDOM_SEED_MIN = 100000;
const RANDOM_SEED_SPAN = 900000;

/**
 * Normalizes a user-provided map identifier into a URL-safe lowercase slug.
 */
export function sanitizeMapSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Parses integer seed strings into numbers so numeric defaults match engine presets,
 * while preserving alphanumeric strings for named seeds.
 */
export function parseProceduralSeed(seedText: string): number | string {
  const trimmed = seedText.trim();
  if (trimmed.length === 0) {
    return DEFAULT_NUMERIC_SEED;
  }
  if (/^-?\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (Number.isSafeInteger(numeric)) {
      return numeric;
    }
  }
  return trimmed;
}

/**
 * Generates a fresh 6-digit random seed string for procedural generation inputs.
 */
export function createRandomSeed(): string {
  return String(Math.floor(RANDOM_SEED_MIN + Math.random() * RANDOM_SEED_SPAN));
}
