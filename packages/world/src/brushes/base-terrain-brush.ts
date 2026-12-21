import type { MapAsset, TerrainChunkDTO } from "@villages/shared";
import {
  cloneMapAsset,
  computeMapBounds,
  getChunkCellSize,
  getChunkResolution,
  getChunkSampleStep,
} from "../map";
import { smoothstep } from "../generator";

export type WorldBrushTarget = {
  worldX: number;
  worldZ: number;
  radius: number;
};

export type BrushGridMode = "cell-center" | "vertex";

export type BrushCellContext<TOptions extends WorldBrushTarget, TState = null> = {
  chunk: TerrainChunkDTO;
  map: MapAsset;
  options: TOptions;
  state: TState;
  row: number;
  column: number;
  worldX: number;
  worldZ: number;
  distance: number;
  effectiveRadius: number;
};

type AxisRange = {
  min: number;
  max: number;
};

/**
 * Template base class for world-space terrain brushes operating across chunk boundaries.
 */
export abstract class BaseTerrainBrush<TOptions extends WorldBrushTarget, TState = null> {
  public apply(map: MapAsset, options: TOptions): MapAsset {
    const next = cloneMapAsset(map);
    if (!this.shouldApply(options)) {
      return next;
    }

    const state = this.createStrokeState(next, options);
    const radius = this.getEffectiveRadius(options);

    for (const chunk of next.chunks) {
      if (!this.intersectsChunk(options, radius, next, chunk)) {
        continue;
      }
      this.processChunk(chunk, next, options, state);
    }

    next.bounds = computeMapBounds(next.chunks);
    return next;
  }

  protected shouldApply(_options: TOptions): boolean {
    return true;
  }

  protected createStrokeState(_map: MapAsset, _options: TOptions): TState {
    return null as TState;
  }

  protected getEffectiveRadius(options: TOptions): number {
    return options.radius;
  }

  protected getGridMode(): BrushGridMode {
    return "cell-center";
  }

  protected prepareChunk(_chunk: TerrainChunkDTO, _map: MapAsset, _options: TOptions): void {
    // Default no-op; subclasses may allocate optional chunk layers.
  }

  protected finalizeChunk(
    _chunk: TerrainChunkDTO,
    _map: MapAsset,
    _options: TOptions,
    _modifiedCells: Array<{ row: number; column: number }>
  ): void {
    // Default no-op; subclasses may run post-stroke chunk updates.
  }

  protected abstract applyToCell(context: BrushCellContext<TOptions, TState>): boolean;

  protected clampIndex(value: number, max: number): number {
    return Math.max(0, Math.min(max, value));
  }

  protected intersectsChunk(
    options: WorldBrushTarget,
    radius: number,
    map: MapAsset,
    chunk: TerrainChunkDTO
  ): boolean {
    const minX = chunk.x * map.chunkSize;
    const minZ = chunk.z * map.chunkSize;
    const maxX = minX + chunk.size;
    const maxZ = minZ + chunk.size;
    const nearestX = Math.max(minX, Math.min(maxX, options.worldX));
    const nearestZ = Math.max(minZ, Math.min(maxZ, options.worldZ));
    return Math.hypot(nearestX - options.worldX, nearestZ - options.worldZ) <= radius;
  }

  protected computeCosineFalloff(distance: number, radius: number): number {
    if (radius <= 0) {
      return distance === 0 ? 1 : 0;
    }
    const normalized = distance / radius;
    return Math.cos((normalized * Math.PI) / 2) ** 2;
  }

  protected computeSmoothFalloff(distance: number, radius: number): number {
    if (radius <= 0) {
      return distance === 0 ? 1 : 0;
    }
    if (distance >= radius) {
      return 0;
    }
    return 1 - smoothstep(0, 1, distance / radius);
  }

  private processChunk(
    chunk: TerrainChunkDTO,
    map: MapAsset,
    options: TOptions,
    state: TState
  ): void {
    this.prepareChunk(chunk, map, options);

    const resolution = getChunkResolution(chunk);
    const gridMode = this.getGridMode();
    const step = gridMode === "vertex" ? getChunkSampleStep(chunk) : getChunkCellSize(chunk);
    const radius = this.getEffectiveRadius(options);
    const originX = chunk.x * map.chunkSize;
    const originZ = chunk.z * map.chunkSize;

    const colRange = this.computeAxisRange({
      targetCoord: options.worldX,
      radius,
      originCoord: originX,
      step,
      resolution,
    });
    const rowRange = this.computeAxisRange({
      targetCoord: options.worldZ,
      radius,
      originCoord: originZ,
      step,
      resolution,
    });
    const modifiedCells: Array<{ row: number; column: number }> = [];

    for (let row = rowRange.min; row <= rowRange.max; row += 1) {
      const sampleWorldZ = originZ + this.resolveLocalCoord(row, resolution, chunk.size, step);
      for (let column = colRange.min; column <= colRange.max; column += 1) {
        const sampleWorldX = originX + this.resolveLocalCoord(column, resolution, chunk.size, step);
        const changed = this.processCell({
          chunk,
          map,
          options,
          state,
          row,
          column,
          worldX: sampleWorldX,
          worldZ: sampleWorldZ,
          radius,
        });
        if (changed) {
          modifiedCells.push({ row, column });
        }
      }
    }

    this.finalizeChunk(chunk, map, options, modifiedCells);
  }

  private processCell(params: {
    chunk: TerrainChunkDTO;
    map: MapAsset;
    options: TOptions;
    state: TState;
    row: number;
    column: number;
    worldX: number;
    worldZ: number;
    radius: number;
  }): boolean {
    const distance = Math.hypot(
      params.worldX - params.options.worldX,
      params.worldZ - params.options.worldZ
    );
    if (distance > params.radius) {
      return false;
    }
    return this.applyToCell({
      chunk: params.chunk,
      map: params.map,
      options: params.options,
      state: params.state,
      row: params.row,
      column: params.column,
      worldX: params.worldX,
      worldZ: params.worldZ,
      distance,
      effectiveRadius: params.radius,
    });
  }

  private computeAxisRange(params: {
    targetCoord: number;
    radius: number;
    originCoord: number;
    step: number;
    resolution: number;
  }): AxisRange {
    const { targetCoord, radius, originCoord, step, resolution } = params;
    if (step <= 0) {
      return { min: 0, max: 0 };
    }
    return {
      min: this.clampIndex(Math.floor((targetCoord - radius - originCoord) / step), resolution - 1),
      max: this.clampIndex(Math.ceil((targetCoord + radius - originCoord) / step), resolution - 1),
    };
  }

  private resolveLocalCoord(
    index: number,
    resolution: number,
    chunkSize: number,
    step: number
  ): number {
    if (this.getGridMode() === "cell-center") {
      return (index + 0.5) * step;
    }
    if (index === 0) {
      return 0;
    }
    if (index === resolution - 1) {
      return chunkSize;
    }
    return index * step;
  }
}
