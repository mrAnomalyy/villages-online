import { terraceElevation, type BiomeElevationContext, type BiomeStrategy } from "./biome-types";

/**
 * Biome strategy for flat-topped terraced plateaus and mesas using stepped elevation thresholds.
 */
export class PlateauBiomeStrategy implements BiomeStrategy {
  public readonly type: "plateau" | "mesa";

  constructor(type: "plateau" | "mesa" = "plateau") {
    this.type = type;
  }

  public static evaluate(normalizedNoise: number, baseHeight: number, heightScale: number): number {
    const terraced = terraceElevation(normalizedNoise, 4, 0.65);
    return baseHeight + terraced * heightScale;
  }

  public computeElevation(context: BiomeElevationContext): number {
    return PlateauBiomeStrategy.evaluate(
      context.normalizedNoise,
      context.baseHeight,
      context.heightScale
    );
  }
}
