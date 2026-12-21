import { smoothstep, type BiomeElevationContext, type BiomeStrategy } from "./biome-types";
import { HillsBiomeStrategy } from "./hills-biome";
import { MountainsBiomeStrategy } from "./mountains-biome";
import { PlainsBiomeStrategy } from "./plains-biome";
import { PlateauBiomeStrategy } from "./plateau-biome";
import { ValleyBiomeStrategy } from "./valley-biome";

/**
 * Macro-scale continentalness strategy smoothly blending valley, plains, hills, plateau, and mountains.
 */
export class MixedBiomeStrategy implements BiomeStrategy {
  public readonly type = "mixed" as const;

  public computeElevation(context: BiomeElevationContext): number {
    const contNoise = context.continentalNoise.noise2D(
      context.worldX * (context.scale * 0.2),
      context.worldZ * (context.scale * 0.2)
    );
    const cont = (contNoise + 1) * 0.5;
    const norm = context.normalizedNoise;

    if (cont <= 0.25) {
      return this.blendBand(
        ValleyBiomeStrategy.evaluate(norm, -0.5, 8.0),
        PlainsBiomeStrategy.evaluate(norm, 2.0, 4.0),
        smoothstep(0.0, 0.25, cont)
      );
    }

    if (cont <= 0.5) {
      return this.blendBand(
        PlainsBiomeStrategy.evaluate(norm, 2.0, 4.0),
        HillsBiomeStrategy.evaluate(norm, 3.5, 14.0),
        smoothstep(0.25, 0.5, cont)
      );
    }

    if (cont <= 0.75) {
      return this.blendBand(
        HillsBiomeStrategy.evaluate(norm, 3.5, 14.0),
        PlateauBiomeStrategy.evaluate(norm, 4.5, 20.0),
        smoothstep(0.5, 0.75, cont)
      );
    }

    return this.blendBand(
      PlateauBiomeStrategy.evaluate(norm, 4.5, 20.0),
      MountainsBiomeStrategy.evaluate(context, 6.0, 36.0),
      smoothstep(0.75, 1.0, cont)
    );
  }

  private blendBand(lower: number, upper: number, weight: number): number {
    return lower * (1 - weight) + upper * weight;
  }
}
