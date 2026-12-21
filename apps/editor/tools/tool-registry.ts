import { ChunkTool } from "./chunk-tool";
import {
  EDITOR_MODE_ITEMS,
  type EditorMode,
  type EditorModeItem,
  type EditorTool,
} from "./editor-tool";
import { NpcTool } from "./npc-tool";
import { ProceduralBrushTool } from "./procedural-brush-tool";
import { SurfacePaintTool } from "./surface-paint-tool";
import { TerrainSculptTool } from "./terrain-sculpt-tool";
import { WaterPaintTool } from "./water-paint-tool";

/**
 * Registry mapping editor tool mode identifiers and hotkeys to EditorTool strategies.
 */
export class ToolRegistry {
  private readonly tools: Map<EditorMode, EditorTool>;
  private readonly hotkeys: Map<string, EditorMode>;

  constructor(tools?: readonly EditorTool[]) {
    const resolvedTools = tools ?? [
      new ChunkTool(),
      new TerrainSculptTool(),
      new WaterPaintTool(),
      new SurfacePaintTool(),
      new ProceduralBrushTool(),
      new NpcTool(),
    ];

    this.tools = new Map(resolvedTools.map((tool) => [tool.id, tool]));
    this.hotkeys = new Map(EDITOR_MODE_ITEMS.map((item) => [item.hotkey.toLowerCase(), item.mode]));
  }

  public get(mode: EditorMode): EditorTool {
    const tool = this.tools.get(mode);
    if (!tool) {
      throw new Error(`Unknown editor tool mode: ${mode}`);
    }
    return tool;
  }

  public isBrushMode(mode: EditorMode): boolean {
    return this.get(mode).isBrush;
  }

  public getModes(): readonly EditorModeItem[] {
    return EDITOR_MODE_ITEMS;
  }

  public resolveHotkey(key: string): EditorMode | null {
    return this.hotkeys.get(key.toLowerCase()) ?? null;
  }
}
