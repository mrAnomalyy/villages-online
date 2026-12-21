import type { MapAsset, TerrainChunkDTO } from "@villages/shared";
import { getChunkResolution } from "../map";

export type HeightCellDelta = {
  row: number;
  column: number;
  oldHeight: number;
  newHeight: number;
};

export type WaterCellDelta = {
  row: number;
  column: number;
  oldValue: boolean;
  newValue: boolean;
};

export type SurfaceCellDelta = {
  row: number;
  column: number;
  oldValue: number;
  newValue: number;
};

export type LayerChange<TCell> = {
  chunkId: string;
  cells: TCell[];
};

export type LayerAdapter<TValue, TCell> = {
  getMatrix: (chunk: TerrainChunkDTO) => TValue[][] | undefined;
  ensureMatrix?: (chunk: TerrainChunkDTO) => TValue[][];
  defaultValue?: TValue;
  createDelta: (row: number, column: number, oldValue: TValue, newValue: TValue) => TCell;
  getCellPosition: (cell: TCell) => { row: number; column: number };
  getCellValue: (cell: TCell, direction: "undo" | "redo") => TValue;
};

export const HEIGHT_LAYER_ADAPTER: LayerAdapter<number, HeightCellDelta> = {
  getMatrix: (chunk) => chunk.heights,
  createDelta: (row, column, oldHeight, newHeight) => ({ row, column, oldHeight, newHeight }),
  getCellPosition: (cell) => ({ row: cell.row, column: cell.column }),
  getCellValue: (cell, direction) => (direction === "undo" ? cell.oldHeight : cell.newHeight),
};

export const WATER_LAYER_ADAPTER: LayerAdapter<boolean, WaterCellDelta> = {
  getMatrix: (chunk) => chunk.water,
  createDelta: (row, column, oldValue, newValue) => ({ row, column, oldValue, newValue }),
  getCellPosition: (cell) => ({ row: cell.row, column: cell.column }),
  getCellValue: (cell, direction) => (direction === "undo" ? cell.oldValue : cell.newValue),
};

export const SURFACE_LAYER_ADAPTER: LayerAdapter<number, SurfaceCellDelta> = {
  getMatrix: (chunk) => chunk.surface,
  ensureMatrix: (chunk) => {
    if (!chunk.surface) {
      const resolution = getChunkResolution(chunk);
      chunk.surface = Array.from({ length: resolution }, () =>
        Array.from({ length: resolution }, () => 0)
      );
    }
    return chunk.surface;
  },
  defaultValue: 0,
  createDelta: (row, column, oldValue, newValue) => ({ row, column, oldValue, newValue }),
  getCellPosition: (cell) => ({ row: cell.row, column: cell.column }),
  getCellValue: (cell, direction) => (direction === "undo" ? cell.oldValue : cell.newValue),
};

/**
 * Generic sparse diff and patch applier across chunk 2D matrix layers (heights, water, surface).
 */
export class ChunkLayerDiffer {
  public diff<TValue, TCell>(
    before: MapAsset,
    after: MapAsset,
    adapter: LayerAdapter<TValue, TCell>
  ): Array<LayerChange<TCell>> {
    const result: Array<LayerChange<TCell>> = [];

    for (const beforeChunk of before.chunks) {
      const afterChunk = after.chunks.find((c) => c.id === beforeChunk.id);
      if (!afterChunk) {
        continue;
      }
      const cells = this.diffChunk(beforeChunk, afterChunk, adapter);
      if (cells.length > 0) {
        result.push({ chunkId: beforeChunk.id, cells });
      }
    }

    return result;
  }

  public apply<TValue, TCell>(
    map: MapAsset,
    changes: Array<LayerChange<TCell>>,
    direction: "undo" | "redo",
    adapter: LayerAdapter<TValue, TCell>
  ): void {
    for (const change of changes) {
      const chunk = map.chunks.find((c) => c.id === change.chunkId);
      if (!chunk) {
        continue;
      }
      const matrix = adapter.ensureMatrix ? adapter.ensureMatrix(chunk) : adapter.getMatrix(chunk);
      if (!matrix) {
        continue;
      }
      this.applyChunkCells(matrix, change.cells, direction, adapter);
    }
  }

  public diffHeights(before: MapAsset, after: MapAsset): Array<LayerChange<HeightCellDelta>> {
    return this.diff(before, after, HEIGHT_LAYER_ADAPTER);
  }

  public diffWater(before: MapAsset, after: MapAsset): Array<LayerChange<WaterCellDelta>> {
    return this.diff(before, after, WATER_LAYER_ADAPTER);
  }

  public diffSurface(before: MapAsset, after: MapAsset): Array<LayerChange<SurfaceCellDelta>> {
    return this.diff(before, after, SURFACE_LAYER_ADAPTER);
  }

  public applyHeights(
    map: MapAsset,
    changes: Array<LayerChange<HeightCellDelta>>,
    direction: "undo" | "redo"
  ): void {
    this.apply(map, changes, direction, HEIGHT_LAYER_ADAPTER);
  }

  public applyWater(
    map: MapAsset,
    changes: Array<LayerChange<WaterCellDelta>>,
    direction: "undo" | "redo"
  ): void {
    this.apply(map, changes, direction, WATER_LAYER_ADAPTER);
  }

  public applySurface(
    map: MapAsset,
    changes: Array<LayerChange<SurfaceCellDelta>>,
    direction: "undo" | "redo"
  ): void {
    this.apply(map, changes, direction, SURFACE_LAYER_ADAPTER);
  }

  private diffChunk<TValue, TCell>(
    beforeChunk: TerrainChunkDTO,
    afterChunk: TerrainChunkDTO,
    adapter: LayerAdapter<TValue, TCell>
  ): TCell[] {
    const beforeMatrix = adapter.getMatrix(beforeChunk);
    const afterMatrix = adapter.getMatrix(afterChunk);
    const resolution = getChunkResolution(beforeChunk);
    const usesDefault = adapter.defaultValue !== undefined;
    const rowCount = usesDefault ? resolution : (beforeMatrix?.length ?? 0);
    const cells: TCell[] = [];

    for (let row = 0; row < rowCount; row += 1) {
      this.diffRow(beforeMatrix?.[row], afterMatrix?.[row], { row, resolution, adapter }, cells);
    }

    return cells;
  }

  private diffRow<TValue, TCell>(
    beforeRow: TValue[] | undefined,
    afterRow: TValue[] | undefined,
    context: { row: number; resolution: number; adapter: LayerAdapter<TValue, TCell> },
    cells: TCell[]
  ): void {
    const { row, resolution, adapter } = context;
    const fallback = adapter.defaultValue;
    if (fallback === undefined && (!beforeRow || !afterRow)) {
      return;
    }

    const colCount = fallback !== undefined ? resolution : beforeRow!.length;
    for (let col = 0; col < colCount; col += 1) {
      const oldValue = beforeRow?.[col] ?? fallback!;
      const newValue = afterRow?.[col] ?? fallback!;
      if (oldValue !== newValue) {
        cells.push(adapter.createDelta(row, col, oldValue, newValue));
      }
    }
  }

  private applyChunkCells<TValue, TCell>(
    matrix: TValue[][],
    cells: TCell[],
    direction: "undo" | "redo",
    adapter: LayerAdapter<TValue, TCell>
  ): void {
    for (const cell of cells) {
      const { row, column } = adapter.getCellPosition(cell);
      if (matrix[row] && column < matrix[row].length) {
        matrix[row][column] = adapter.getCellValue(cell, direction);
      }
    }
  }
}
