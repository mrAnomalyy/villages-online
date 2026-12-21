import type { MapAsset, MapNpcDefinition, NpcBehavior, TerrainChunkDTO } from "@villages/shared";
import {
  createNpcDefinition,
  deleteNpcDefinition,
  getHeightAt,
  removePatrolPoint,
  updateNpcDefinition,
  type EditorTransaction,
} from "@villages/world";

export type NpcActionResult = {
  map: MapAsset;
  selectedNpcId?: string | null;
  status: string;
  transaction?: EditorTransaction;
};

const DEFAULT_WANDER_RADIUS = 4;
const DEFAULT_FALLBACK_POS = { x: 8, y: 1, z: 8 };

/**
 * Encapsulates NPC creation, property updates, patrol editing, and deletion.
 */
export class EditorNpcActions {
  public createNpc(map: MapAsset, selectedChunk: TerrainChunkDTO | null): NpcActionResult {
    const position = selectedChunk
      ? {
          x: selectedChunk.x * selectedChunk.size + selectedChunk.size / 2,
          y:
            getHeightAt(
              map,
              selectedChunk.x * selectedChunk.size + selectedChunk.size / 2,
              selectedChunk.z * selectedChunk.size + selectedChunk.size / 2
            ) + 1,
          z: selectedChunk.z * selectedChunk.size + selectedChunk.size / 2,
        }
      : DEFAULT_FALLBACK_POS;

    const created = createNpcDefinition(map, { position });
    return {
      map: created.map,
      selectedNpcId: created.npc.id,
      status: `Created ${created.npc.label}.`,
      transaction: {
        type: "npc_mutate",
        newNpc: created.npc,
        description: `Create ${created.npc.label}`,
      },
    };
  }

  public renameNpc(map: MapAsset, npc: MapNpcDefinition, label: string): NpcActionResult {
    return {
      map: updateNpcDefinition(map, npc.id, { label }),
      status: `Renamed ${npc.id}.`,
    };
  }

  public changeBehavior(
    map: MapAsset,
    npc: MapNpcDefinition,
    nextType: NpcBehavior["type"]
  ): NpcActionResult {
    return {
      map: updateNpcDefinition(map, npc.id, {
        behavior: this.buildBehavior(npc, nextType),
      }),
      status: `Changed ${npc.label} behavior.`,
    };
  }

  public setWanderRadius(map: MapAsset, npc: MapNpcDefinition, radius: number): NpcActionResult {
    return {
      map: updateNpcDefinition(map, npc.id, {
        behavior: { type: "wandering", radius },
      }),
      status: `Updated ${npc.label} wander radius.`,
    };
  }

  public removePatrolPoint(map: MapAsset, npc: MapNpcDefinition, index: number): NpcActionResult {
    return {
      map: removePatrolPoint(map, npc.id, index),
      status: `Removed patrol point ${index + 1}.`,
    };
  }

  public deleteNpc(map: MapAsset, npc: MapNpcDefinition): NpcActionResult {
    const nextMap = deleteNpcDefinition(map, npc.id);
    const nextSelectedNpcId = map.npcs.find((candidate) => candidate.id !== npc.id)?.id ?? null;

    return {
      map: nextMap,
      selectedNpcId: nextSelectedNpcId,
      status: `Deleted ${npc.label}.`,
      transaction: {
        type: "npc_mutate",
        oldNpc: npc,
        description: `Delete ${npc.label}`,
      },
    };
  }

  private buildBehavior(npc: MapNpcDefinition, nextType: NpcBehavior["type"]): NpcBehavior {
    if (nextType === "standing") {
      return { type: "standing" };
    }
    if (nextType === "wandering") {
      return {
        type: "wandering",
        radius: npc.behavior.type === "wandering" ? npc.behavior.radius : DEFAULT_WANDER_RADIUS,
      };
    }
    if (npc.behavior.type === "patrol") {
      return npc.behavior;
    }
    return {
      type: "patrol",
      points: [
        { ...npc.position },
        { x: npc.position.x + 1, y: npc.position.y, z: npc.position.z + 1 },
      ],
    };
  }
}
