import type { EditorTransaction } from "@villages/world";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

/**
 * Selects chunks on terrain pick without mutating the active map.
 */
export class ChunkTool implements EditorTool {
  public readonly id = "chunk" as const;
  public readonly isBrush = false;

  public applyPick(context: ToolPickContext): ToolPickResult {
    return {
      status: `Selected chunk ${context.pick.chunkId}.`,
    };
  }

  public buildTransaction(_context: TransactionBuildContext): EditorTransaction | null {
    return null;
  }

  public getPreviewStyle(_context: PreviewStyleContext): BrushPreviewStyle | null {
    return null;
  }
}
