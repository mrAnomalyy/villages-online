import type { BiomeElevationContext, BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for concave valley basins dipping toward or below water level.
 */
export class ValleyBiomeStrategy implements BiomeStrategy {
  public readonly type = "valley" as const;

  public static evaluate(normalizedNoise: number, baseHeight: number, heightScale: number): number {
    const basin = Math.pow(normalizedNoise, 1.5);
    return baseHeight + basin * heightScale;
  }

  public computeElevation(context: BiomeElevationContext): number {
    return ValleyBiomeStrategy.evaluate(
      context.normalizedNoise,
      context.baseHeight,
      context.heightScale
    );
  }
}
