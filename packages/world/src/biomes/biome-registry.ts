import { BIOME_PRESETS, type BiomePreset, type BiomeStrategy, type BiomeType } from "./biome-types";
import { HillsBiomeStrategy } from "./hills-biome";
import { MixedBiomeStrategy } from "./mixed-biome";
import { MountainsBiomeStrategy } from "./mountains-biome";
import { PlainsBiomeStrategy } from "./plains-biome";
import { PlateauBiomeStrategy } from "./plateau-biome";
import { RiverBiomeStrategy } from "./river-biome";
import { ValleyBiomeStrategy } from "./valley-biome";

/**
 * Registry mapping `BiomeType` keys to `BiomeStrategy` instances and preset configurations.
 */
export class BiomeRegistry {
  private readonly strategies: Map<BiomeType, BiomeStrategy>;
  private readonly fallback: BiomeStrategy;

  constructor(strategies?: BiomeStrategy[]) {
    this.fallback = new MixedBiomeStrategy();
    const initial = strategies ?? [
      new PlainsBiomeStrategy(),
      new HillsBiomeStrategy(),
      new MountainsBiomeStrategy(),
      new PlateauBiomeStrategy("plateau"),
      new PlateauBiomeStrategy("mesa"),
      new ValleyBiomeStrategy(),
      new RiverBiomeStrategy(),
      this.fallback,
    ];
    this.strategies = new Map(initial.map((strategy) => [strategy.type, strategy]));
  }

  public register(strategy: BiomeStrategy): void {
    this.strategies.set(strategy.type, strategy);
  }

  public get(biome: BiomeType): BiomeStrategy {
    return this.strategies.get(biome) ?? this.fallback;
  }

  public getPreset(biome: BiomeType): BiomePreset {
    return BIOME_PRESETS[biome] ?? BIOME_PRESETS.mixed;
  }
}
