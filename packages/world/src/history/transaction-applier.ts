import type { MapAsset, MapBounds, MapNpcDefinition, TerrainChunkDTO } from "@villages/shared";
import { cloneMapAsset, computeMapBounds } from "../map";
import {
  ChunkLayerDiffer,
  type HeightCellDelta,
  type LayerChange,
  type SurfaceCellDelta,
  type WaterCellDelta,
} from "./layer-differ";

export type TransactionDirection = "undo" | "redo";

export type EditorTransaction =
  | {
      type: "sculpt_terrain";
      changes: Array<LayerChange<HeightCellDelta>>;
      description?: string;
    }
  | {
      type: "paint_water";
      changes: Array<LayerChange<WaterCellDelta>>;
      description?: string;
    }
  | {
      type: "paint_surface";
      changes: Array<LayerChange<SurfaceCellDelta>>;
      description?: string;
    }
  | {
      type: "add_chunk";
      chunk: TerrainChunkDTO;
      previousBounds: MapBounds;
      newBounds: MapBounds;
      description?: string;
    }
  | {
      type: "remove_chunk";
      chunk: TerrainChunkDTO;
      previousBounds: MapBounds;
      newBounds: MapBounds;
      description?: string;
    }
  | {
      type: "replace_chunk";
      oldChunk: TerrainChunkDTO;
      newChunk: TerrainChunkDTO;
      description?: string;
    }
  | {
      type: "procedural_brush";
      heightChanges: Array<LayerChange<HeightCellDelta>>;
      waterChanges: Array<LayerChange<WaterCellDelta>>;
      surfaceChanges: Array<LayerChange<SurfaceCellDelta>>;
      description?: string;
    }
  | {
      type: "npc_mutate";
      oldNpc?: MapNpcDefinition;
      newNpc?: MapNpcDefinition;
      description?: string;
    };

type TransactionType = EditorTransaction["type"];
type TransactionOf<TType extends TransactionType> = Extract<EditorTransaction, { type: TType }>;
type TransactionHandler<TType extends TransactionType> = (
  map: MapAsset,
  transaction: TransactionOf<TType>,
  direction: TransactionDirection
) => void;
type TransactionHandlerMap = {
  [K in TransactionType]: TransactionHandler<K>;
};

function cloneChunk(chunk: TerrainChunkDTO): TerrainChunkDTO {
  return {
    ...chunk,
    heights: chunk.heights.map((row) => [...row]),
    water: chunk.water.map((row) => [...row]),
    surface: chunk.surface ? chunk.surface.map((row) => [...row]) : undefined,
  };
}

/**
 * Applies reversible editor transactions forward ("redo") or backward ("undo")
 * using a strategy handler map keyed by transaction type.
 */
export class TransactionApplier {
  private readonly differ: ChunkLayerDiffer;
  private readonly handlers: TransactionHandlerMap;

  constructor(differ: ChunkLayerDiffer = new ChunkLayerDiffer()) {
    this.differ = differ;
    this.handlers = {
      sculpt_terrain: (map, tx, direction) => this.applySculptTerrain(map, tx, direction),
      paint_water: (map, tx, direction) => this.applyPaintWater(map, tx, direction),
      paint_surface: (map, tx, direction) => this.applyPaintSurface(map, tx, direction),
      add_chunk: (map, tx, direction) => this.applyAddChunk(map, tx, direction),
      remove_chunk: (map, tx, direction) => this.applyRemoveChunk(map, tx, direction),
      replace_chunk: (map, tx, direction) => this.applyReplaceChunk(map, tx, direction),
      procedural_brush: (map, tx, direction) => this.applyProceduralBrush(map, tx, direction),
      npc_mutate: (map, tx, direction) => this.applyNpcMutate(map, tx, direction),
    };
  }

  public apply(
    map: MapAsset,
    transaction: EditorTransaction,
    direction: TransactionDirection
  ): MapAsset {
    const next = cloneMapAsset(map);
    this.dispatch(next, transaction, direction);
    return next;
  }

  private dispatch<TType extends TransactionType>(
    map: MapAsset,
    transaction: TransactionOf<TType>,
    direction: TransactionDirection
  ): void {
    const handler = this.handlers[transaction.type] as TransactionHandler<TType>;
    handler(map, transaction, direction);
  }

  private applySculptTerrain(
    map: MapAsset,
    tx: TransactionOf<"sculpt_terrain">,
    direction: TransactionDirection
  ): void {
    this.differ.applyHeights(map, tx.changes, direction);
    map.bounds = computeMapBounds(map.chunks);
  }

  private applyPaintWater(
    map: MapAsset,
    tx: TransactionOf<"paint_water">,
    direction: TransactionDirection
  ): void {
    this.differ.applyWater(map, tx.changes, direction);
    map.bounds = computeMapBounds(map.chunks);
  }

  private applyPaintSurface(
    map: MapAsset,
    tx: TransactionOf<"paint_surface">,
    direction: TransactionDirection
  ): void {
    this.differ.applySurface(map, tx.changes, direction);
    map.bounds = computeMapBounds(map.chunks);
  }

  private applyAddChunk(
    map: MapAsset,
    tx: TransactionOf<"add_chunk">,
    direction: TransactionDirection
  ): void {
    const shouldPresent = direction === "redo";
    const bounds = direction === "undo" ? tx.previousBounds : tx.newBounds;
    this.applyChunkToggle(map, tx.chunk, bounds, shouldPresent);
  }

  private applyRemoveChunk(
    map: MapAsset,
    tx: TransactionOf<"remove_chunk">,
    direction: TransactionDirection
  ): void {
    const shouldPresent = direction === "undo";
    const bounds = direction === "undo" ? tx.previousBounds : tx.newBounds;
    this.applyChunkToggle(map, tx.chunk, bounds, shouldPresent);
  }

  private applyChunkToggle(
    map: MapAsset,
    chunk: TerrainChunkDTO,
    bounds: MapBounds,
    shouldPresent: boolean
  ): void {
    if (!shouldPresent) {
      map.chunks = map.chunks.filter((c) => c.id !== chunk.id);
      map.bounds = bounds;
      return;
    }
    if (!map.chunks.some((c) => c.id === chunk.id)) {
      map.chunks.push(cloneChunk(chunk));
      map.chunks.sort((left, right) => left.z - right.z || left.x - right.x);
    }
    map.bounds = bounds;
  }

  private applyReplaceChunk(
    map: MapAsset,
    tx: TransactionOf<"replace_chunk">,
    direction: TransactionDirection
  ): void {
    const replacement = cloneChunk(direction === "undo" ? tx.oldChunk : tx.newChunk);
    const index = map.chunks.findIndex((c) => c.id === replacement.id);
    if (index >= 0) {
      map.chunks[index] = replacement;
    } else {
      map.chunks.push(replacement);
      map.chunks.sort((left, right) => left.z - right.z || left.x - right.x);
    }
    map.bounds = computeMapBounds(map.chunks);
  }

  private applyProceduralBrush(
    map: MapAsset,
    tx: TransactionOf<"procedural_brush">,
    direction: TransactionDirection
  ): void {
    this.differ.applyHeights(map, tx.heightChanges, direction);
    this.differ.applyWater(map, tx.waterChanges, direction);
    this.differ.applySurface(map, tx.surfaceChanges, direction);
    map.bounds = computeMapBounds(map.chunks);
  }

  private applyNpcMutate(
    map: MapAsset,
    tx: TransactionOf<"npc_mutate">,
    direction: TransactionDirection
  ): void {
    const incoming = direction === "undo" ? tx.oldNpc : tx.newNpc;
    const outgoing = direction === "undo" ? tx.newNpc : tx.oldNpc;

    if (incoming) {
      const targetId = outgoing?.id ?? incoming.id;
      const index = map.npcs.findIndex((npc) => npc.id === targetId);
      if (index >= 0) {
        map.npcs[index] = { ...incoming };
      } else {
        map.npcs.push({ ...incoming });
      }
      return;
    }

    if (outgoing) {
      map.npcs = map.npcs.filter((npc) => npc.id !== outgoing.id);
    }
  }
}
