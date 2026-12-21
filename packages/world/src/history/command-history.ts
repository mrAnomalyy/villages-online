import type { MapAsset } from "@villages/shared";
import {
  TransactionApplier,
  type EditorTransaction,
  type TransactionDirection,
} from "./transaction-applier";

export type HistoryState = {
  undoStack: EditorTransaction[];
  redoStack: EditorTransaction[];
  maxDepth: number;
};

export type HistoryStepResult = {
  map: MapAsset;
  state: HistoryState;
  transaction: EditorTransaction;
};

const DEFAULT_MAX_HISTORY_DEPTH = 50;

/**
 * Immutable bounded undo/redo stack controller for editor transactions.
 */
export class CommandHistory {
  private readonly applier: TransactionApplier;

  constructor(applier: TransactionApplier = new TransactionApplier()) {
    this.applier = applier;
  }

  public createState(maxDepth = DEFAULT_MAX_HISTORY_DEPTH): HistoryState {
    return {
      undoStack: [],
      redoStack: [],
      maxDepth,
    };
  }

  public push(state: HistoryState, transaction: EditorTransaction): HistoryState {
    const nextUndo = [...state.undoStack, transaction];
    if (nextUndo.length > state.maxDepth) {
      nextUndo.shift();
    }
    return {
      ...state,
      undoStack: nextUndo,
      redoStack: [],
    };
  }

  public canUndo(state: HistoryState): boolean {
    return state.undoStack.length > 0;
  }

  public canRedo(state: HistoryState): boolean {
    return state.redoStack.length > 0;
  }

  public undo(map: MapAsset, state: HistoryState): HistoryStepResult | null {
    return this.step(map, state, "undo");
  }

  public redo(map: MapAsset, state: HistoryState): HistoryStepResult | null {
    return this.step(map, state, "redo");
  }

  private step(
    map: MapAsset,
    state: HistoryState,
    direction: TransactionDirection
  ): HistoryStepResult | null {
    const sourceStack = direction === "undo" ? state.undoStack : state.redoStack;
    if (sourceStack.length === 0) {
      return null;
    }

    const transaction = sourceStack[sourceStack.length - 1];
    const nextSource = sourceStack.slice(0, -1);
    const nextTarget =
      direction === "undo" ? [...state.redoStack, transaction] : [...state.undoStack, transaction];

    const updatedMap = this.applier.apply(map, transaction, direction);

    return {
      map: updatedMap,
      state: {
        ...state,
        undoStack: direction === "undo" ? nextSource : nextTarget,
        redoStack: direction === "undo" ? nextTarget : nextSource,
      },
      transaction,
    };
  }
}
