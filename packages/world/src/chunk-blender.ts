import type { TerrainChunkDTO } from "@villages/shared";
import { generateChunkSurface, smoothstep } from "./generator";
import { getChunkResolution } from "./map";

export type ChunkEdgeDirection = "west" | "east" | "south" | "north";

export type ChunkBlendOptions = {
  edgeBlendCells: number;
  waterLevel: number;
  paintSurfaceMaterials: boolean;
};

type EdgeDescriptor = {
  direction: ChunkEdgeDirection;
  dx: number;
  dz: number;
  getDistance: (row: number, col: number, resolution: number) => number;
  getAxisIndex: (row: number, col: number) => number;
  readNeighborCell: (neighbor: TerrainChunkDTO, pos: number, neighborRes: number) => number;
};

type NeighborEdgeEntry = {
  descriptor: EdgeDescriptor;
  neighbor: TerrainChunkDTO;
};

type EdgeInfluence = {
  dist: number;
  alpha: number;
  targetHeight: number;
};

type BlendCellContext = {
  row: number;
  col: number;
  resolution: number;
  activeEdges: NeighborEdgeEntry[];
  edgeBlendCells: number;
};

const EDGE_DESCRIPTORS: readonly EdgeDescriptor[] = [
  {
    direction: "west",
    dx: -1,
    dz: 0,
    getDistance: (_row, col) => col,
    getAxisIndex: (row) => row,
    readNeighborCell: (neighbor, pos, neighborRes) => neighbor.heights[pos][neighborRes - 1],
  },
  {
    direction: "east",
    dx: 1,
    dz: 0,
    getDistance: (_row, col, resolution) => resolution - 1 - col,
    getAxisIndex: (row) => row,
    readNeighborCell: (neighbor, pos) => neighbor.heights[pos][0],
  },
  {
    direction: "south",
    dx: 0,
    dz: -1,
    getDistance: (row) => row,
    getAxisIndex: (_row, col) => col,
    readNeighborCell: (neighbor, pos, neighborRes) => neighbor.heights[neighborRes - 1][pos],
  },
  {
    direction: "north",
    dx: 0,
    dz: 1,
    getDistance: (row, _col, resolution) => resolution - 1 - row,
    getAxisIndex: (_row, col) => col,
    readNeighborCell: (neighbor, pos) => neighbor.heights[0][pos],
  },
];

/**
 * Smoothly blends procedural chunk border heights with adjacent neighbor chunks
 * across all four cardinal edges.
 */
export class ChunkEdgeBlender {
  public blend(
    chunk: TerrainChunkDTO,
    neighbors: TerrainChunkDTO[],
    options: ChunkBlendOptions
  ): TerrainChunkDTO {
    if (options.edgeBlendCells <= 0) {
      return chunk;
    }

    const activeEdges = this.findNeighborEdges(chunk, neighbors);
    if (activeEdges.length === 0) {
      return chunk;
    }

    const resolution = getChunkResolution(chunk);
    const blendedHeights = chunk.heights.map((row) => [...row]);

    for (let row = 0; row < resolution; row += 1) {
      for (let col = 0; col < resolution; col += 1) {
        blendedHeights[row][col] = this.computeBlendedCellHeight(chunk.heights[row][col], {
          row,
          col,
          resolution,
          activeEdges,
          edgeBlendCells: options.edgeBlendCells,
        });
      }
    }

    const water = chunk.water.map((row, rowIndex) =>
      row.map((_, colIndex) => blendedHeights[rowIndex][colIndex] <= options.waterLevel)
    );

    const result: TerrainChunkDTO = {
      ...chunk,
      heights: blendedHeights,
      water,
    };

    if (options.paintSurfaceMaterials) {
      result.surface = generateChunkSurface(blendedHeights, chunk.size, options.waterLevel);
    }

    return result;
  }

  private findNeighborEdges(
    chunk: TerrainChunkDTO,
    neighbors: TerrainChunkDTO[]
  ): NeighborEdgeEntry[] {
    const entries: NeighborEdgeEntry[] = [];
    for (const descriptor of EDGE_DESCRIPTORS) {
      const neighbor = neighbors.find(
        (candidate) =>
          candidate.x === chunk.x + descriptor.dx && candidate.z === chunk.z + descriptor.dz
      );
      if (neighbor) {
        entries.push({ descriptor, neighbor });
      }
    }
    return entries;
  }

  private computeBlendedCellHeight(baseHeight: number, context: BlendCellContext): number {
    const influences = this.collectInfluences(context);
    if (influences.length === 0) {
      return baseHeight;
    }

    // Exact border cells (dist === 0) lock directly to adjacent neighbor edges so shared
    // seams match within floating-point precision; interior cells weight by alpha / dist.
    const borderInfluences = influences.filter((inf) => inf.dist === 0);
    if (borderInfluences.length > 0) {
      const sum = borderInfluences.reduce((acc, inf) => acc + inf.targetHeight, 0);
      return sum / borderInfluences.length;
    }

    return this.blendInteriorHeight(baseHeight, influences);
  }

  private collectInfluences(context: BlendCellContext): EdgeInfluence[] {
    const { row, col, resolution, activeEdges, edgeBlendCells } = context;
    const influences: EdgeInfluence[] = [];
    for (const { descriptor, neighbor } of activeEdges) {
      const dist = descriptor.getDistance(row, col, resolution);
      if (dist >= edgeBlendCells) {
        continue;
      }
      const axisIndex = descriptor.getAxisIndex(row, col);
      influences.push({
        dist,
        alpha: 1 - smoothstep(0, 1, dist / edgeBlendCells),
        targetHeight: this.sampleNeighborEdgeHeight(neighbor, descriptor, axisIndex, resolution),
      });
    }
    return influences;
  }

  private blendInteriorHeight(baseHeight: number, influences: EdgeInfluence[]): number {
    let maxAlpha = 0;
    let weightedSum = 0;
    let weightTotal = 0;

    for (const inf of influences) {
      if (inf.alpha > maxAlpha) {
        maxAlpha = inf.alpha;
      }
      const weight = inf.alpha / inf.dist;
      weightedSum += weight * inf.targetHeight;
      weightTotal += weight;
    }

    if (weightTotal <= 0 || maxAlpha <= 0) {
      return baseHeight;
    }

    const neighborTarget = weightedSum / weightTotal;
    return baseHeight + (neighborTarget - baseHeight) * maxAlpha;
  }

  private sampleNeighborEdgeHeight(
    neighbor: TerrainChunkDTO,
    descriptor: EdgeDescriptor,
    index: number,
    targetResolution: number
  ): number {
    const neighborRes = getChunkResolution(neighbor);
    const t = targetResolution > 1 ? index / (targetResolution - 1) : 0;
    const samplePos = t * (neighborRes - 1);
    const lo = Math.floor(samplePos);
    const hi = Math.min(neighborRes - 1, lo + 1);
    const frac = samplePos - lo;

    const vLo = descriptor.readNeighborCell(neighbor, lo, neighborRes);
    if (lo === hi || frac === 0) {
      return vLo;
    }
    const vHi = descriptor.readNeighborCell(neighbor, hi, neighborRes);
    return vLo + (vHi - vLo) * frac;
  }
}
