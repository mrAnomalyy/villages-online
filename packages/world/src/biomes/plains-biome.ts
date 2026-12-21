import type { BiomeElevationContext, BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for gentle, smooth rolling meadow plains.
 */
export class PlainsBiomeStrategy implements BiomeStrategy {
  public readonly type = "plains" as const;

  public static evaluate(normalizedNoise: number, baseHeight: number, heightScale: number): number {
    return baseHeight + Math.pow(normalizedNoise, 1.15) * heightScale;
  }

  public computeElevation(context: BiomeElevationContext): number {
    return PlainsBiomeStrategy.evaluate(
      context.normalizedNoise,
      context.baseHeight,
      context.heightScale
    );
  }
}
