import type { MapNpcDefinition, Vector3Like } from "@villages/shared";
import {
  appendPatrolPoint,
  createNpcDefinition,
  getHeightAt,
  updateNpcDefinition,
  type EditorTransaction,
} from "@villages/world";
import type {
  BrushPreviewStyle,
  EditorTool,
  PreviewStyleContext,
  ToolPickContext,
  ToolPickResult,
  TransactionBuildContext,
} from "./editor-tool";

/**
 * Places new NPCs, moves the selected NPC, or appends patrol waypoints on terrain picks.
 */
export class NpcTool implements EditorTool {
  public readonly id = "npc" as const;
  public readonly isBrush = false;

  public applyPick(context: ToolPickContext): ToolPickResult {
    const { map, pick, selectedNpc } = context;
    const snappedPosition: Vector3Like = {
      x: pick.worldX,
      y: getHeightAt(map, pick.worldX, pick.worldZ) + 1,
      z: pick.worldZ,
    };

    if (!selectedNpc) {
      return this.createNpcAt(context, snappedPosition);
    }

    if (context.npcClickMode === "patrol") {
      return this.appendPatrol(context, selectedNpc, snappedPosition);
    }

    return this.moveNpc(context, selectedNpc, snappedPosition);
  }

  public buildTransaction(_context: TransactionBuildContext): EditorTransaction | null {
    return null;
  }

  public getPreviewStyle(_context: PreviewStyleContext): BrushPreviewStyle | null {
    return null;
  }

  private createNpcAt(context: ToolPickContext, position: Vector3Like): ToolPickResult {
    const created = createNpcDefinition(context.map, {
      position,
      label: `NPC ${context.map.npcs.length + 1}`,
    });

    return {
      map: created.map,
      dirty: true,
      selectedNpcId: created.npc.id,
      status: `Created ${created.npc.label}.`,
      transaction: {
        type: "npc_mutate",
        newNpc: created.npc,
        description: `Create ${created.npc.label}`,
      },
    };
  }

  private appendPatrol(
    context: ToolPickContext,
    selectedNpc: MapNpcDefinition,
    position: Vector3Like
  ): ToolPickResult {
    const nextMap = appendPatrolPoint(context.map, selectedNpc.id, position);
    const updatedNpc = nextMap.npcs.find((npc) => npc.id === selectedNpc.id);

    return {
      map: nextMap,
      dirty: true,
      status: `Added patrol point for ${selectedNpc.label}.`,
      transaction: updatedNpc
        ? {
            type: "npc_mutate",
            oldNpc: selectedNpc,
            newNpc: updatedNpc,
            description: `Add patrol point for ${selectedNpc.label}`,
          }
        : undefined,
    };
  }

  private moveNpc(
    context: ToolPickContext,
    selectedNpc: MapNpcDefinition,
    position: Vector3Like
  ): ToolPickResult {
    const nextMap = updateNpcDefinition(context.map, selectedNpc.id, { position });
    const updatedNpc = nextMap.npcs.find((npc) => npc.id === selectedNpc.id);

    return {
      map: nextMap,
      dirty: true,
      status: `Moved ${selectedNpc.label}.`,
      transaction: updatedNpc
        ? {
            type: "npc_mutate",
            oldNpc: selectedNpc,
            newNpc: updatedNpc,
            description: `Move ${selectedNpc.label}`,
          }
        : undefined,
    };
  }
}
