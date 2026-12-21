import type { BiomeElevationContext, BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for river-corridor base terrain.
 */
export class RiverBiomeStrategy implements BiomeStrategy {
  public readonly type = "river" as const;

  public computeElevation(context: BiomeElevationContext): number {
    const norm = context.normalizedNoise;
    const smooth = norm * norm * (3 - 2 * norm);
    return context.baseHeight + smooth * context.heightScale;
  }
}
