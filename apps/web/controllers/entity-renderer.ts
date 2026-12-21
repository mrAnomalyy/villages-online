import type * as BabylonCore from "@babylonjs/core";
import type { Mesh, Scene, StandardMaterial, Vector3 } from "@babylonjs/core";
import type { EntitySnapshot } from "@villages/shared";

const PLAYER_LERP_FACTOR = 0.3;
const PLAYER_BODY_OFFSET_Y = 1;
const PLAYER_PLATE_OFFSET_Y = 3.2;
const ENTITY_PLATE_OFFSET_Y = 3.1;

type EntityMaterials = {
  playerMale: StandardMaterial;
  playerFemale: StandardMaterial;
  remoteMale: StandardMaterial;
  remoteFemale: StandardMaterial;
  npc: StandardMaterial;
};

/**
 * Renders the local player mesh, remote player/NPC meshes, and billboarded nameplates,
 * reusing scratch Vector3 instances during frame updates to avoid per-frame allocations.
 */
export class EntityRenderer {
  private readonly core: typeof BabylonCore;
  private readonly scene: Scene;
  private readonly materials: EntityMaterials;
  private readonly playerMesh: Mesh;
  private readonly playerNameplate: Mesh;
  private readonly playerTargetScratch: Vector3;
  private readonly plateTargetScratch: Vector3;
  private readonly entityMeshes = new Map<string, Mesh>();
  private readonly nameplates = new Map<string, Mesh>();

  constructor(core: typeof BabylonCore, scene: Scene, initialPlayer: EntitySnapshot) {
    this.core = core;
    this.scene = scene;
    this.materials = this.createMaterials();
    this.playerTargetScratch = new core.Vector3(0, 0, 0);
    this.plateTargetScratch = new core.Vector3(0, 0, 0);

    this.playerMesh = core.MeshBuilder.CreateBox("player", { size: 1.2, height: 2.2 }, this.scene);
    this.playerMesh.material =
      initialPlayer.bodyType === "female" ? this.materials.playerFemale : this.materials.playerMale;
    this.playerMesh.position.copyFromFloats(
      initialPlayer.position.x,
      initialPlayer.position.y + PLAYER_BODY_OFFSET_Y,
      initialPlayer.position.z
    );

    this.playerNameplate = this.createNameplate("player-self", initialPlayer.label);
    this.playerNameplate.position.copyFromFloats(
      initialPlayer.position.x,
      initialPlayer.position.y + PLAYER_PLATE_OFFSET_Y,
      initialPlayer.position.z
    );
  }

  public updatePlayer(player: EntitySnapshot): void {
    this.playerMesh.material =
      player.bodyType === "female" ? this.materials.playerFemale : this.materials.playerMale;

    this.playerTargetScratch.copyFromFloats(
      player.position.x,
      player.position.y + PLAYER_BODY_OFFSET_Y,
      player.position.z
    );
    this.core.Vector3.LerpToRef(
      this.playerMesh.position,
      this.playerTargetScratch,
      PLAYER_LERP_FACTOR,
      this.playerMesh.position
    );

    this.plateTargetScratch.copyFromFloats(
      player.position.x,
      player.position.y + PLAYER_PLATE_OFFSET_Y,
      player.position.z
    );
    this.core.Vector3.LerpToRef(
      this.playerNameplate.position,
      this.plateTargetScratch,
      PLAYER_LERP_FACTOR,
      this.playerNameplate.position
    );
  }

  public syncEntities(snapshots: EntitySnapshot[]): void {
    const activeIds = new Set(snapshots.map((snapshot) => snapshot.id));

    for (const id of Array.from(this.entityMeshes.keys())) {
      if (!activeIds.has(id)) {
        this.despawnEntity(id);
      }
    }

    for (const snapshot of snapshots) {
      this.upsertEntity(snapshot);
    }
  }

  public despawnEntity(entityId: string): void {
    const mesh = this.entityMeshes.get(entityId);
    if (mesh) {
      mesh.dispose();
      this.entityMeshes.delete(entityId);
    }

    const plate = this.nameplates.get(entityId);
    if (plate) {
      this.disposeNameplateMesh(plate);
      this.nameplates.delete(entityId);
    }
  }

  public dispose(): void {
    this.playerMesh.dispose();
    this.disposeNameplateMesh(this.playerNameplate);

    for (const id of Array.from(this.entityMeshes.keys())) {
      this.despawnEntity(id);
    }
    for (const id of Array.from(this.nameplates.keys())) {
      this.despawnEntity(id);
    }

    Object.values(this.materials).forEach((material) => material.dispose());
  }

  private createMaterials(): EntityMaterials {
    return {
      playerMale: this.createColorMaterial("player", 0.83, 0.67, 0.24),
      playerFemale: this.createColorMaterial("player-female", 0.94, 0.45, 0.73),
      remoteMale: this.createColorMaterial("remote-player", 0.36, 0.72, 0.93),
      remoteFemale: this.createColorMaterial("remote-player-female", 0.97, 0.58, 0.8),
      npc: this.createColorMaterial("npc", 0.76, 0.31, 0.27),
    };
  }

  private createColorMaterial(
    name: string,
    ...rgb: [r: number, g: number, b: number]
  ): StandardMaterial {
    const [r, g, b] = rgb;
    const material = new this.core.StandardMaterial(name, this.scene);
    material.diffuseColor = new this.core.Color3(r, g, b);
    return material;
  }

  private upsertEntity(snapshot: EntitySnapshot): void {
    let mesh = this.entityMeshes.get(snapshot.id);
    if (!mesh) {
      mesh = this.core.MeshBuilder.CreateBox(
        snapshot.id,
        snapshot.kind === "player" ? { size: 1.15, height: 2.1 } : { size: 1.1, height: 2 },
        this.scene
      );
      mesh.material = this.resolveEntityMaterial(snapshot);
      this.entityMeshes.set(snapshot.id, mesh);
    }
    mesh.position.copyFromFloats(
      snapshot.position.x,
      snapshot.position.y + PLAYER_BODY_OFFSET_Y,
      snapshot.position.z
    );

    let plate = this.nameplates.get(snapshot.id);
    if (!plate) {
      plate = this.createNameplate(snapshot.id, snapshot.label);
      this.nameplates.set(snapshot.id, plate);
    }
    plate.position.copyFromFloats(
      snapshot.position.x,
      snapshot.position.y + ENTITY_PLATE_OFFSET_Y,
      snapshot.position.z
    );
  }

  private resolveEntityMaterial(snapshot: EntitySnapshot): StandardMaterial {
    if (snapshot.kind !== "player") {
      return this.materials.npc;
    }
    return snapshot.bodyType === "female" ? this.materials.remoteFemale : this.materials.remoteMale;
  }

  private createNameplate(id: string, label: string): Mesh {
    const plane = this.core.MeshBuilder.CreatePlane(
      `${id}-nameplate`,
      { width: 2.8, height: 0.7 },
      this.scene
    );
    const texture = new this.core.DynamicTexture(
      `${id}-nameplate-texture`,
      { width: 512, height: 128 },
      this.scene
    );
    texture.hasAlpha = true;
    this.paintNameplateTexture(texture.getContext() as unknown as CanvasRenderingContext2D, label);
    texture.update();

    const material = new this.core.StandardMaterial(`${id}-nameplate-material`, this.scene);
    material.diffuseTexture = texture;
    material.emissiveColor = this.core.Color3.White();
    material.backFaceCulling = false;
    material.useAlphaFromDiffuseTexture = true;
    plane.material = material;
    plane.billboardMode = this.core.Mesh.BILLBOARDMODE_ALL;
    plane.isPickable = false;
    return plane;
  }

  private paintNameplateTexture(context: CanvasRenderingContext2D, label: string): void {
    context.clearRect(0, 0, 512, 128);
    context.fillStyle = "rgba(7, 15, 28, 0.72)";
    context.fillRect(16, 18, 480, 92);
    context.strokeStyle = "rgba(242, 231, 211, 0.85)";
    context.lineWidth = 4;
    context.strokeRect(16, 18, 480, 92);
    context.font = "bold 52px Georgia";
    context.fillStyle = "#f7f2e8";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(label, 256, 64);
  }

  private disposeNameplateMesh(plate: Mesh): void {
    const material = plate.material as StandardMaterial | null;
    plate.dispose();
    if (material) {
      material.diffuseTexture?.dispose();
      material.dispose();
    }
  }
}
