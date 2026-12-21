import type * as BabylonCore from "@babylonjs/core";
import type { Mesh, Scene, StandardMaterial } from "@babylonjs/core";
import type { MapAsset, SurfaceMaterialId } from "@villages/shared";
import { getHeightAt } from "@villages/world";
import type { EditorMode, TerrainPick } from "../tools/editor-tool";
import type { ToolRegistry } from "../tools/tool-registry";

export type BrushPreviewSyncParams = {
  map: MapAsset;
  mode: EditorMode;
  brushRadius: number;
  surfaceMaterial: SurfaceMaterialId;
  hoverPick: TerrainPick | null;
  toolRegistry: ToolRegistry;
};

const NPC_HEIGHT = 2.2;
const NPC_HALF_HEIGHT = 1.1;
const SELECTED_NPC_SCALE = 1.3;
const CHUNK_HIGHLIGHT_HEIGHT = 0.15;
const CHUNK_HIGHLIGHT_ALPHA = 0.18;
const CHUNK_HIGHLIGHT_Y_OFFSET = 0.5;
const PATROL_Y_OFFSET = 0.25;
const BRUSH_PREVIEW_HEIGHT = 0.12;
const BRUSH_PREVIEW_TESSELLATION = 48;
const BRUSH_PREVIEW_ALPHA = 0.28;
const BRUSH_PREVIEW_Y_OFFSET = 0.18;

/**
 * Manages editor 3D overlay visuals (NPC markers, chunk highlight, patrol path, brush preview).
 */
export class EditorOverlayManager {
  private readonly core: typeof BabylonCore;
  private readonly scene: Scene;
  private readonly npcMaterial: StandardMaterial;
  private readonly selectedNpcMaterial: StandardMaterial;
  private readonly chunkHighlightMaterial: StandardMaterial;
  private readonly brushPreviewMaterial: StandardMaterial;
  private npcMeshes: Mesh[] = [];
  private chunkHighlight: Mesh | null = null;
  private patrolPath: Mesh | null = null;
  private brushPreview: Mesh | null = null;

  constructor(core: typeof BabylonCore, scene: Scene) {
    this.core = core;
    this.scene = scene;

    const { Color3, StandardMaterial } = core;
    this.npcMaterial = new StandardMaterial("npc-marker", scene);
    this.npcMaterial.diffuseColor = new Color3(0.95, 0.58, 0.22);

    this.selectedNpcMaterial = new StandardMaterial("npc-marker-selected", scene);
    this.selectedNpcMaterial.diffuseColor = new Color3(1, 0.86, 0.4);

    this.chunkHighlightMaterial = new StandardMaterial("chunk-highlight", scene);
    this.chunkHighlightMaterial.diffuseColor = new Color3(0.68, 0.86, 0.95);
    this.chunkHighlightMaterial.alpha = CHUNK_HIGHLIGHT_ALPHA;

    this.brushPreviewMaterial = new StandardMaterial("brush-preview", scene);
    this.brushPreviewMaterial.diffuseColor = new Color3(0.53, 0.92, 0.94);
    this.brushPreviewMaterial.emissiveColor = new Color3(0.14, 0.32, 0.35);
    this.brushPreviewMaterial.alpha = BRUSH_PREVIEW_ALPHA;
  }

  public syncNpcMeshes(map: MapAsset, selectedNpcId: string | null): void {
    const { MeshBuilder } = this.core;
    this.npcMeshes.forEach((mesh) => mesh.dispose());

    this.npcMeshes = map.npcs.map((npc) => {
      const selected = selectedNpcId === npc.id;
      const marker = MeshBuilder.CreateCylinder(
        `npc-${npc.id}`,
        { height: NPC_HEIGHT, diameter: selected ? SELECTED_NPC_SCALE : 1 },
        this.scene
      );
      marker.position.copyFromFloats(
        npc.position.x,
        npc.position.y + NPC_HALF_HEIGHT,
        npc.position.z
      );
      marker.material = selected ? this.selectedNpcMaterial : this.npcMaterial;
      marker.metadata = { kind: "npc", npcId: npc.id };
      return marker;
    });
  }

  public syncSelectionState(
    map: MapAsset,
    selectedChunkId: string | null,
    selectedNpcId: string | null
  ): void {
    this.updateNpcSelection(selectedNpcId);
    this.updateChunkHighlight(map, selectedChunkId);
    this.updatePatrolPath(map, selectedNpcId);
  }

  public syncBrushPreview(params: BrushPreviewSyncParams): void {
    const style = params.toolRegistry.get(params.mode).getPreviewStyle({
      brushRadius: params.brushRadius,
      surfaceMaterial: params.surfaceMaterial,
    });

    if (!style || !params.hoverPick) {
      this.brushPreview?.dispose();
      this.brushPreview = null;
      return;
    }

    const preview = this.ensureBrushPreviewMesh();
    preview.scaling.x = style.diameter;
    preview.scaling.z = style.diameter;
    preview.position.copyFromFloats(
      params.hoverPick.worldX,
      getHeightAt(params.map, params.hoverPick.worldX, params.hoverPick.worldZ) +
        BRUSH_PREVIEW_Y_OFFSET,
      params.hoverPick.worldZ
    );

    const { Color3 } = this.core;
    this.brushPreviewMaterial.diffuseColor = new Color3(
      style.diffuseColor[0],
      style.diffuseColor[1],
      style.diffuseColor[2]
    );
    this.brushPreviewMaterial.emissiveColor = new Color3(
      style.emissiveColor[0],
      style.emissiveColor[1],
      style.emissiveColor[2]
    );
  }

  public dispose(): void {
    this.npcMeshes.forEach((mesh) => mesh.dispose());
    this.npcMeshes = [];
    this.chunkHighlight?.dispose();
    this.chunkHighlight = null;
    this.patrolPath?.dispose();
    this.patrolPath = null;
    this.brushPreview?.dispose();
    this.brushPreview = null;
    this.npcMaterial.dispose();
    this.selectedNpcMaterial.dispose();
    this.chunkHighlightMaterial.dispose();
    this.brushPreviewMaterial.dispose();
  }

  private updateNpcSelection(selectedNpcId: string | null): void {
    for (const mesh of this.npcMeshes) {
      const metadata = mesh.metadata as { kind: "npc"; npcId: string } | undefined;
      if (!metadata) {
        continue;
      }
      const selected = metadata.npcId === selectedNpcId;
      mesh.scaling.x = selected ? SELECTED_NPC_SCALE : 1;
      mesh.scaling.z = selected ? SELECTED_NPC_SCALE : 1;
      mesh.material = selected ? this.selectedNpcMaterial : this.npcMaterial;
    }
  }

  private updateChunkHighlight(map: MapAsset, selectedChunkId: string | null): void {
    this.chunkHighlight?.dispose();
    this.chunkHighlight = null;

    const selectedChunk = map.chunks.find((chunk) => chunk.id === selectedChunkId);
    if (!selectedChunk) {
      return;
    }

    const highlight = this.core.MeshBuilder.CreateBox(
      `highlight-${selectedChunk.id}`,
      {
        width: selectedChunk.size,
        depth: selectedChunk.size,
        height: CHUNK_HIGHLIGHT_HEIGHT,
      },
      this.scene
    );
    highlight.position.copyFromFloats(
      selectedChunk.x * selectedChunk.size + selectedChunk.size / 2,
      map.waterLevel + CHUNK_HIGHLIGHT_Y_OFFSET,
      selectedChunk.z * selectedChunk.size + selectedChunk.size / 2
    );
    highlight.material = this.chunkHighlightMaterial;
    highlight.isPickable = false;
    this.chunkHighlight = highlight;
  }

  private updatePatrolPath(map: MapAsset, selectedNpcId: string | null): void {
    this.patrolPath?.dispose();
    this.patrolPath = null;

    const selectedNpc = map.npcs.find((npc) => npc.id === selectedNpcId);
    if (selectedNpc?.behavior.type !== "patrol") {
      return;
    }

    const { Color3, MeshBuilder, Vector3 } = this.core;
    const patrolPath = MeshBuilder.CreateLines(
      `patrol-${selectedNpc.id}`,
      {
        points: selectedNpc.behavior.points.map(
          (point) =>
            new Vector3(point.x, getHeightAt(map, point.x, point.z) + PATROL_Y_OFFSET, point.z)
        ),
      },
      this.scene
    );
    patrolPath.color = new Color3(0.96, 0.9, 0.56);
    patrolPath.isPickable = false;
    this.patrolPath = patrolPath;
  }

  private ensureBrushPreviewMesh(): Mesh {
    if (this.brushPreview) {
      return this.brushPreview;
    }
    const preview = this.core.MeshBuilder.CreateCylinder(
      "brush-preview",
      {
        height: BRUSH_PREVIEW_HEIGHT,
        diameter: 1,
        tessellation: BRUSH_PREVIEW_TESSELLATION,
      },
      this.scene
    );
    preview.material = this.brushPreviewMaterial;
    preview.isPickable = false;
    this.brushPreview = preview;
    return preview;
  }
}
