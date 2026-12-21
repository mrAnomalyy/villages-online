import { CHUNK_RESOLUTION, type TerrainChunkDTO, type WaterMask } from "@villages/shared";

export interface TerrainCellVisit {
  row: number;
  column: number;
  worldX: number;
  worldZ: number;
  distance: number;
}

export interface EmptyChunkOptions {
  x: number;
  z: number;
  size: number;
  resolution?: number;
  height?: number;
}

interface RowRadiusVisitParams {
  row: number;
  minCol: number;
  maxCol: number;
  originX: number;
  cellSize: number;
  worldX: number;
  worldZ: number;
  sampleWorldZ: number;
  radius: number;
  visitor: (cell: TerrainCellVisit) => void;
}

function clampIndex(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

/**
 * Encapsulates a single terrain chunk's height, water, and surface grids along with spatial queries.
 */
export class TerrainChunk {
  public readonly id: string;
  public readonly x: number;
  public readonly z: number;
  public readonly size: number;
  public readonly resolution: number;
  public heights: number[][];
  public water: WaterMask;
  public surface?: number[][];

  constructor(dto: TerrainChunkDTO) {
    this.id = dto.id;
    this.x = dto.x;
    this.z = dto.z;
    this.size = dto.size;
    this.resolution = dto.resolution;
    this.heights = dto.heights;
    this.water = dto.water;
    this.surface = dto.surface;
  }

  public static getId(x: number, z: number): string {
    return `${x}:${z}`;
  }

  public static createWaterMask(size: number, fill = false): WaterMask {
    return Array.from({ length: size }, () => Array.from({ length: size }, () => fill));
  }

  public static createEmpty(options: EmptyChunkOptions): TerrainChunk {
    const resolution = options.resolution ?? CHUNK_RESOLUTION;
    const height = options.height ?? 1;
    return new TerrainChunk({
      id: TerrainChunk.getId(options.x, options.z),
      x: options.x,
      z: options.z,
      size: options.size,
      resolution,
      heights: Array.from({ length: resolution }, () =>
        Array.from({ length: resolution }, () => height)
      ),
      water: TerrainChunk.createWaterMask(resolution),
      surface: Array.from({ length: resolution }, () =>
        Array.from({ length: resolution }, () => 0)
      ),
    });
  }

  public getSampleStep(): number {
    return this.resolution > 1 ? this.size / (this.resolution - 1) : this.size;
  }

  public getCellSize(): number {
    return this.size / this.resolution;
  }

  public getHeightAtLocal(localX: number, localZ: number): number {
    if (this.resolution === 1) {
      return this.heights[0][0];
    }

    const maxIndex = this.resolution - 1;
    const sampleX = clampIndex((localX / this.size) * maxIndex, maxIndex);
    const sampleZ = clampIndex((localZ / this.size) * maxIndex, maxIndex);
    const left = Math.floor(sampleX);
    const top = Math.floor(sampleZ);
    const right = Math.min(left + 1, maxIndex);
    const bottom = Math.min(top + 1, maxIndex);
    const blendX = sampleX - left;
    const blendZ = sampleZ - top;

    const topHeight = this.heights[top][left] * (1 - blendX) + this.heights[top][right] * blendX;
    const bottomHeight =
      this.heights[bottom][left] * (1 - blendX) + this.heights[bottom][right] * blendX;

    return topHeight * (1 - blendZ) + bottomHeight * blendZ;
  }

  public getWaterAtLocal(localX: number, localZ: number): boolean {
    const maxIndex = this.resolution - 1;
    const localColumn = clampIndex(Math.floor((localX / this.size) * this.resolution), maxIndex);
    const localRow = clampIndex(Math.floor((localZ / this.size) * this.resolution), maxIndex);
    return this.water[localRow][localColumn];
  }

  public forEachCellInRadius(
    worldX: number,
    worldZ: number,
    radius: number,
    visitor: (cell: TerrainCellVisit) => void
  ): void {
    const cellSize = this.getCellSize();
    const originX = this.x * this.size;
    const originZ = this.z * this.size;
    const maxIndex = this.resolution - 1;
    const minCol = clampIndex(Math.floor((worldX - radius - originX) / cellSize), maxIndex);
    const maxCol = clampIndex(Math.ceil((worldX + radius - originX) / cellSize), maxIndex);
    const minRow = clampIndex(Math.floor((worldZ - radius - originZ) / cellSize), maxIndex);
    const maxRow = clampIndex(Math.ceil((worldZ + radius - originZ) / cellSize), maxIndex);

    for (let row = minRow; row <= maxRow; row += 1) {
      const sampleWorldZ = originZ + (row + 0.5) * cellSize;
      this.visitRowCellsInRadius({
        row,
        minCol,
        maxCol,
        originX,
        cellSize,
        worldX,
        worldZ,
        sampleWorldZ,
        radius,
        visitor,
      });
    }
  }

  public cloneLayer<T extends number | boolean>(layer: T[][]): T[][] {
    return layer.map((row) => [...row]);
  }

  public clone(): TerrainChunk {
    return new TerrainChunk({
      id: this.id,
      x: this.x,
      z: this.z,
      size: this.size,
      resolution: this.resolution,
      heights: this.cloneLayer(this.heights),
      water: this.cloneLayer(this.water),
      ...(this.surface ? { surface: this.cloneLayer(this.surface) } : {}),
    });
  }

  public toDTO(): TerrainChunkDTO {
    return {
      id: this.id,
      x: this.x,
      z: this.z,
      size: this.size,
      resolution: this.resolution,
      heights: this.heights,
      water: this.water,
      ...(this.surface ? { surface: this.surface } : {}),
    };
  }

  private visitRowCellsInRadius(params: RowRadiusVisitParams): void {
    const {
      row,
      minCol,
      maxCol,
      originX,
      cellSize,
      worldX,
      worldZ,
      sampleWorldZ,
      radius,
      visitor,
    } = params;

    for (let column = minCol; column <= maxCol; column += 1) {
      const sampleWorldX = originX + (column + 0.5) * cellSize;
      const distance = Math.hypot(sampleWorldX - worldX, sampleWorldZ - worldZ);
      if (distance <= radius) {
        visitor({ row, column, worldX: sampleWorldX, worldZ: sampleWorldZ, distance });
      }
    }
  }
}
