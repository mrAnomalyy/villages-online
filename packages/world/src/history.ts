import type { MapAsset } from "@villages/shared";
import {
  CommandHistory,
  type HistoryState,
  type HistoryStepResult,
} from "./history/command-history";
import {
  ChunkLayerDiffer,
  type HeightCellDelta,
  type LayerChange,
  type SurfaceCellDelta,
  type WaterCellDelta,
} from "./history/layer-differ";
import {
  TransactionApplier,
  type EditorTransaction,
  type TransactionDirection,
} from "./history/transaction-applier";

export { CommandHistory } from "./history/command-history";
export type { HistoryState, HistoryStepResult } from "./history/command-history";
export {
  ChunkLayerDiffer,
  HEIGHT_LAYER_ADAPTER,
  SURFACE_LAYER_ADAPTER,
  WATER_LAYER_ADAPTER,
} from "./history/layer-differ";
export type {
  HeightCellDelta,
  LayerAdapter,
  LayerChange,
  SurfaceCellDelta,
  WaterCellDelta,
} from "./history/layer-differ";
export { TransactionApplier } from "./history/transaction-applier";
export type { EditorTransaction, TransactionDirection } from "./history/transaction-applier";

const layerDiffer = new ChunkLayerDiffer();
const transactionApplier = new TransactionApplier(layerDiffer);
const commandHistory = new CommandHistory(transactionApplier);

export function createHistoryState(maxDepth = 50): HistoryState {
  return commandHistory.createState(maxDepth);
}

export function pushTransaction(state: HistoryState, transaction: EditorTransaction): HistoryState {
  return commandHistory.push(state, transaction);
}

export function canUndo(state: HistoryState): boolean {
  return commandHistory.canUndo(state);
}

export function canRedo(state: HistoryState): boolean {
  return commandHistory.canRedo(state);
}

export function applyTransaction(
  map: MapAsset,
  transaction: EditorTransaction,
  direction: TransactionDirection
): MapAsset {
  return transactionApplier.apply(map, transaction, direction);
}

export function undo(map: MapAsset, state: HistoryState): HistoryStepResult | null {
  return commandHistory.undo(map, state);
}

export function redo(map: MapAsset, state: HistoryState): HistoryStepResult | null {
  return commandHistory.redo(map, state);
}

export function diffMapHeights(
  before: MapAsset,
  after: MapAsset
): Array<LayerChange<HeightCellDelta>> {
  return layerDiffer.diffHeights(before, after);
}

export function diffMapWater(
  before: MapAsset,
  after: MapAsset
): Array<LayerChange<WaterCellDelta>> {
  return layerDiffer.diffWater(before, after);
}

export function diffMapSurface(
  before: MapAsset,
  after: MapAsset
): Array<LayerChange<SurfaceCellDelta>> {
  return layerDiffer.diffSurface(before, after);
}
