import type { BiomeElevationContext, BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for medium-frequency, moderate-elevation rolling hills.
 */
export class HillsBiomeStrategy implements BiomeStrategy {
  public readonly type = "hills" as const;

  public static evaluate(normalizedNoise: number, baseHeight: number, heightScale: number): number {
    const smooth = normalizedNoise * normalizedNoise * (3 - 2 * normalizedNoise);
    return baseHeight + smooth * heightScale;
  }

  public computeElevation(context: BiomeElevationContext): number {
    return HillsBiomeStrategy.evaluate(
      context.normalizedNoise,
      context.baseHeight,
      context.heightScale
    );
  }
}
