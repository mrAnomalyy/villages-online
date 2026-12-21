import type { MapAsset, MapNpcDefinition, NpcBehavior, Vector3Like } from "@villages/shared";
import { cloneMapAsset } from "./map";

export type NpcDefinitionPatch = Partial<Omit<MapNpcDefinition, "behavior">> & {
  behavior?: NpcBehavior;
};

const DEFAULT_NPC_POSITION: Vector3Like = { x: 8, y: 1, z: 8 };

/**
 * Immutable CRUD and patrol-point catalog operations for map NPC definitions.
 */
export class NpcCatalog {
  public create(
    map: MapAsset,
    input?: Partial<MapNpcDefinition>
  ): { map: MapAsset; npc: MapNpcDefinition } {
    const next = cloneMapAsset(map);
    const npc: MapNpcDefinition = {
      id: input?.id ?? `npc-${next.npcs.length + 1}`,
      label: input?.label ?? `NPC ${next.npcs.length + 1}`,
      position: input?.position ?? { ...DEFAULT_NPC_POSITION },
      behavior: input?.behavior ?? { type: "standing" },
    };
    next.npcs.push(npc);
    return { map: next, npc };
  }

  public update(map: MapAsset, npcId: string, patch: NpcDefinitionPatch): MapAsset {
    const next = cloneMapAsset(map);
    next.npcs = next.npcs.map((npc) =>
      npc.id === npcId
        ? {
            ...npc,
            ...patch,
            position: patch.position ?? npc.position,
            behavior: patch.behavior ?? npc.behavior,
          }
        : npc
    );
    return next;
  }

  public delete(map: MapAsset, npcId: string): MapAsset {
    const next = cloneMapAsset(map);
    next.npcs = next.npcs.filter((npc) => npc.id !== npcId);
    return next;
  }

  public appendPatrolPoint(map: MapAsset, npcId: string, point: Vector3Like): MapAsset {
    const next = cloneMapAsset(map);
    next.npcs = next.npcs.map((npc) => {
      if (npc.id !== npcId) {
        return npc;
      }
      const points =
        npc.behavior.type === "patrol"
          ? [...npc.behavior.points, point]
          : [{ ...npc.position }, point];
      return {
        ...npc,
        behavior: { type: "patrol", points },
      };
    });
    return next;
  }

  public removePatrolPoint(map: MapAsset, npcId: string, index: number): MapAsset {
    const next = cloneMapAsset(map);
    next.npcs = next.npcs.map((npc) => {
      if (npc.id !== npcId || npc.behavior.type !== "patrol") {
        return npc;
      }
      const points = npc.behavior.points.filter((_, pointIndex) => pointIndex !== index);
      return {
        ...npc,
        behavior: points.length >= 2 ? { type: "patrol", points } : { type: "standing" },
      };
    });
    return next;
  }
}
