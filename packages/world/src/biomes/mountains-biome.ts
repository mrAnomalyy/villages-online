import type { BiomeElevationContext, BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for high-amplitude, ridge-like mountain crags with slope accentuation.
 */
export class MountainsBiomeStrategy implements BiomeStrategy {
  public readonly type = "mountains" as const;

  public static evaluate(
    context: BiomeElevationContext,
    baseHeight: number,
    heightScale: number
  ): number {
    const ridge = 1.0 - Math.abs(context.rawNoise);
    const cragSignal = context.noiseSampler.ridgedFbm(
      context.mountainCragNoise,
      context.worldX * (context.scale * 1.5),
      context.worldZ * (context.scale * 1.5),
      {
        octaves: 4,
        lacunarity: context.lacunarity,
        gain: 0.5,
      }
    );
    const crag = Math.pow(ridge, 2.0) * 0.6 + cragSignal * 0.4;
    const steepSlope = Math.pow(context.normalizedNoise, 2.2);
    return baseHeight + (crag * 0.6 + steepSlope * 0.4) * heightScale;
  }

  public computeElevation(context: BiomeElevationContext): number {
    return MountainsBiomeStrategy.evaluate(context, context.baseHeight, context.heightScale);
  }
}
