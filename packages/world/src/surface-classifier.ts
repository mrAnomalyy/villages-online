import {
  SURFACE_MATERIAL_DIRT,
  SURFACE_MATERIAL_GRASS,
  SURFACE_MATERIAL_ROCK,
  SURFACE_MATERIAL_SAND,
  type SurfaceMaterialId,
} from "@villages/shared";

const SAND_HEIGHT_OFFSET = 1.2;
const ROCK_SLOPE_THRESHOLD = 0.65;
const ROCK_HEIGHT_OFFSET = 18;
const DIRT_SLOPE_THRESHOLD = 0.35;
const DIRT_HEIGHT_OFFSET = 11;

/**
 * Computes terrain slopes and classifies elevation cells into discrete surface material IDs.
 */
export class SurfaceClassifier {
  public computeCellSlope(
    heights: number[][],
    row: number,
    col: number,
    sampleStep: number
  ): number {
    const rows = heights.length;
    const cols = heights[row]?.length ?? 0;
    if (rows === 0 || cols === 0 || sampleStep <= 0) {
      return 0;
    }

    const left = heights[row][Math.max(0, col - 1)];
    const right = heights[row][Math.min(cols - 1, col + 1)];
    const down = heights[Math.max(0, row - 1)][col];
    const up = heights[Math.min(rows - 1, row + 1)][col];

    const dxSpan = this.axisSpan(col, cols, sampleStep);
    const dzSpan = this.axisSpan(row, rows, sampleStep);

    return Math.hypot((right - left) / dxSpan, (up - down) / dzSpan);
  }

  public classifyMaterial(height: number, slope: number, waterLevel: number): SurfaceMaterialId {
    if (height <= waterLevel + SAND_HEIGHT_OFFSET) {
      return SURFACE_MATERIAL_SAND;
    }
    if (slope >= ROCK_SLOPE_THRESHOLD || height >= waterLevel + ROCK_HEIGHT_OFFSET) {
      return SURFACE_MATERIAL_ROCK;
    }
    if (slope >= DIRT_SLOPE_THRESHOLD || height >= waterLevel + DIRT_HEIGHT_OFFSET) {
      return SURFACE_MATERIAL_DIRT;
    }
    return SURFACE_MATERIAL_GRASS;
  }

  public generateChunkSurface(heights: number[][], size: number, waterLevel: number): number[][] {
    const resolution = heights.length;
    const sampleStep = resolution > 1 ? size / (resolution - 1) : size;
    const surface: number[][] = new Array(resolution);

    for (let row = 0; row < resolution; row += 1) {
      const surfaceRow = new Array<number>(resolution);
      for (let col = 0; col < resolution; col += 1) {
        const slope = this.computeCellSlope(heights, row, col, sampleStep);
        surfaceRow[col] = this.classifyMaterial(heights[row][col], slope, waterLevel);
      }
      surface[row] = surfaceRow;
    }

    return surface;
  }

  private axisSpan(index: number, length: number, sampleStep: number): number {
    return index > 0 && index < length - 1 ? 2 * sampleStep : sampleStep;
  }
}
