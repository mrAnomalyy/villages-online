import type * as BabylonCore from "@babylonjs/core";
import type { Mesh, Scene, StandardMaterial } from "@babylonjs/core";
import type { TerrainChunkDTO } from "@villages/shared";
import { getChunkCellSize, getChunkResolution } from "../map";
import { SURFACE_MATERIAL_COLORS } from "./matrix-utils";

export type BabylonCoreModule = typeof BabylonCore;

export type TerrainSceneOptions = {
  dynamicTerrain?: boolean;
  flatShaded?: boolean;
};

export type TerrainChunkVisualConfig = {
  core: BabylonCoreModule;
  scene: Scene;
  chunk: TerrainChunkDTO;
  waterLevel: number;
  terrainMaterial: StandardMaterial;
  waterMaterial: StandardMaterial;
  options: Required<TerrainSceneOptions>;
};

const WATER_SURFACE_Y_OFFSET = 0.05;
const RGBA_STRIDE = 4;
const POSITION_STRIDE = 3;

export function chunkTopologyEqual(left: TerrainChunkDTO, right: TerrainChunkDTO): boolean {
  return (
    left.id === right.id &&
    left.x === right.x &&
    left.z === right.z &&
    left.size === right.size &&
    getChunkResolution(left) === getChunkResolution(right) &&
    left.heights.length === right.heights.length &&
    left.water.length === right.water.length
  );
}

/**
 * Manages the Babylon.js ground mesh and water plane meshes for a single terrain chunk.
 */
export class TerrainChunkVisual {
  public readonly terrainMesh: Mesh;
  public waterMeshes: Mesh[] = [];

  private readonly core: BabylonCoreModule;
  private readonly scene: Scene;
  private readonly waterMaterial: StandardMaterial;
  private readonly options: Required<TerrainSceneOptions>;

  constructor(config: TerrainChunkVisualConfig) {
    this.core = config.core;
    this.scene = config.scene;
    this.waterMaterial = config.waterMaterial;
    this.options = config.options;

    this.terrainMesh = this.createTerrainMesh(config.chunk, config.terrainMaterial);
    this.updatePosition(config.chunk);
    this.applySurfaceColors(config.chunk);
    this.applyHeights(config.chunk);
    this.syncWaterMeshes(config.chunk, config.waterLevel);
  }

  public updatePosition(chunk: TerrainChunkDTO): void {
    this.terrainMesh.position.x = chunk.x * chunk.size + chunk.size / 2;
    this.terrainMesh.position.z = chunk.z * chunk.size + chunk.size / 2;
    this.terrainMesh.metadata = { kind: "chunk", chunkId: chunk.id };
  }

  public applySurfaceColors(chunk: TerrainChunkDTO): void {
    const resolution = getChunkResolution(chunk);
    const colors = new Float32Array(resolution * resolution * RGBA_STRIDE);

    for (let row = 0; row < resolution; row += 1) {
      this.writeSurfaceColorRow(chunk, row, resolution, colors);
    }

    const { ColorKind } = this.core.VertexBuffer;
    if (this.terrainMesh.isVerticesDataPresent(ColorKind)) {
      this.terrainMesh.updateVerticesData(ColorKind, colors);
      return;
    }
    this.terrainMesh.setVerticesData(ColorKind, colors, this.options.dynamicTerrain);
  }

  public applyHeights(chunk: TerrainChunkDTO): void {
    const { VertexBuffer, VertexData } = this.core;
    const positions = this.terrainMesh.getVerticesData(VertexBuffer.PositionKind);
    if (!positions) {
      return;
    }

    for (let row = 0; row < chunk.heights.length; row += 1) {
      const meshRow = chunk.heights.length - 1 - row;
      for (let column = 0; column < chunk.heights[row].length; column += 1) {
        const vertex = meshRow * chunk.heights[row].length + column;
        positions[vertex * POSITION_STRIDE + 1] = chunk.heights[row][column];
      }
    }

    this.terrainMesh.updateVerticesData(VertexBuffer.PositionKind, positions);
    if (this.options.flatShaded) {
      this.terrainMesh.convertToFlatShadedMesh();
      return;
    }

    const normals = this.terrainMesh.getVerticesData(VertexBuffer.NormalKind);
    const indices = this.terrainMesh.getIndices();
    if (normals && indices) {
      VertexData.ComputeNormals(positions, indices, normals);
      this.terrainMesh.updateVerticesData(VertexBuffer.NormalKind, normals);
    }
    this.terrainMesh.refreshBoundingInfo();
  }

  public syncWaterMeshes(chunk: TerrainChunkDTO, waterLevel: number): void {
    this.waterMeshes.forEach((mesh) => mesh.dispose());

    const nextWaterMeshes: Mesh[] = [];
    const resolution = getChunkResolution(chunk);
    const cellSize = getChunkCellSize(chunk);

    for (let row = 0; row < resolution; row += 1) {
      for (let column = 0; column < resolution; column += 1) {
        if (!chunk.water[row][column]) {
          continue;
        }
        nextWaterMeshes.push(this.createWaterMesh(chunk, { row, column, cellSize, waterLevel }));
      }
    }

    this.waterMeshes = nextWaterMeshes;
  }

  public updateWaterLevel(waterLevel: number): void {
    for (const mesh of this.waterMeshes) {
      mesh.position.y = waterLevel + WATER_SURFACE_Y_OFFSET;
    }
  }

  public dispose(): void {
    this.terrainMesh.dispose();
    this.waterMeshes.forEach((mesh) => mesh.dispose());
    this.waterMeshes = [];
  }

  private createTerrainMesh(chunk: TerrainChunkDTO, terrainMaterial: StandardMaterial): Mesh {
    const resolution = getChunkResolution(chunk);
    const terrainMesh = this.core.MeshBuilder.CreateGround(
      `chunk-${chunk.id}`,
      {
        width: chunk.size,
        height: chunk.size,
        subdivisions: resolution - 1,
        updatable: this.options.dynamicTerrain,
      },
      this.scene
    );
    terrainMesh.material = terrainMaterial;
    return terrainMesh;
  }

  private writeSurfaceColorRow(
    chunk: TerrainChunkDTO,
    row: number,
    resolution: number,
    colors: Float32Array
  ): void {
    // MeshBuilder.CreateGround lays out vertex rows from max Z to min Z,
    // which is the reverse of chunk.surface[row] (min Z to max Z; see AGENTS.md §4.1).
    const meshRow = resolution - 1 - row;
    for (let column = 0; column < resolution; column += 1) {
      const vertex = meshRow * resolution + column;
      const materialId = chunk.surface?.[row]?.[column] ?? 0;
      const color = SURFACE_MATERIAL_COLORS[materialId] ?? SURFACE_MATERIAL_COLORS[0];
      const offset = vertex * RGBA_STRIDE;
      colors[offset] = color[0];
      colors[offset + 1] = color[1];
      colors[offset + 2] = color[2];
      colors[offset + 3] = color[3];
    }
  }

  private createWaterMesh(
    chunk: TerrainChunkDTO,
    cell: { row: number; column: number; cellSize: number; waterLevel: number }
  ): Mesh {
    const waterMesh = this.core.MeshBuilder.CreateGround(
      `water-${chunk.id}-${cell.row}-${cell.column}`,
      { width: cell.cellSize, height: cell.cellSize, subdivisions: 1 },
      this.scene
    );
    waterMesh.position.x = chunk.x * chunk.size + (cell.column + 0.5) * cell.cellSize;
    waterMesh.position.z = chunk.z * chunk.size + (cell.row + 0.5) * cell.cellSize;
    waterMesh.position.y = cell.waterLevel + WATER_SURFACE_Y_OFFSET;
    waterMesh.material = this.waterMaterial;
    waterMesh.isPickable = false;
    return waterMesh;
  }
}
