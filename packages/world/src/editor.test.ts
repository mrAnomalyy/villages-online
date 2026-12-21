import { describe, expect, it } from "vitest";
import {
  addChunk,
  addProceduralChunk,
  appendPatrolPoint,
  applyProceduralBrush,
  createNpcDefinition,
  deleteNpcDefinition,
  paintSurface,
  paintWater,
  regenerateProceduralChunk,
  removeChunk,
  removePatrolPoint,
  sculptTerrain,
  updateNpcDefinition,
} from "./editor";
import { loadPublishedMapAsset } from "./asset-store";
import { generateProceduralMap } from "./generator";

describe("editor map mutations", () => {
  it("adds and removes chunks", () => {
    const map = loadPublishedMapAsset();
    const withChunk = addChunk(map, 1, 0);
    expect(withChunk.chunks).toHaveLength(2);
    expect(withChunk.bounds.maxChunkX).toBe(1);

    const removed = removeChunk(withChunk, "1:0");
    expect(removed.chunks).toHaveLength(1);
  });

  it("sculpts terrain up and down", () => {
    const map = loadPublishedMapAsset();
    const targetRow = 28;
    const targetColumn = 28;
    const raised = sculptTerrain(map, {
      worldX: 56,
      worldZ: 56,
      radius: 1,
      delta: 1,
      intensity: 2,
    });
    expect(raised.chunks[0].heights[targetRow][targetColumn]).toBeGreaterThan(
      map.chunks[0].heights[targetRow][targetColumn]
    );

    const lowered = sculptTerrain(raised, {
      worldX: 56,
      worldZ: 56,
      radius: 1,
      delta: -1,
      intensity: 2,
    });
    expect(lowered.chunks[0].heights[targetRow][targetColumn]).toBeLessThan(
      raised.chunks[0].heights[targetRow][targetColumn]
    );
  });

  it("paints and clears water", () => {
    const map = loadPublishedMapAsset();
    const painted = paintWater(map, {
      worldX: 5,
      worldZ: 5,
      radius: 0,
      value: true,
    });
    expect(painted.chunks[0].water[2][2]).toBe(true);

    const cleared = paintWater(painted, {
      worldX: 5,
      worldZ: 111,
      radius: 0,
      value: false,
    });
    expect(cleared.chunks[0].water[55][2]).toBe(false);
  });

  it("paints and erases surface materials", () => {
    const map = loadPublishedMapAsset();
    expect(map.chunks[0].surface).toBeUndefined();

    // Paint cobblestone (2)
    const painted = paintSurface(map, {
      worldX: 5,
      worldZ: 5,
      radius: 0,
      materialId: 2,
    });
    expect(painted.chunks[0].surface).toBeDefined();
    expect(painted.chunks[0].surface![2][2]).toBe(2);

    // Paint dirt (1) in adjacent cell
    const withDirt = paintSurface(painted, {
      worldX: 7,
      worldZ: 5,
      radius: 0,
      materialId: 1,
    });
    expect(withDirt.chunks[0].surface![2][2]).toBe(2);
    expect(withDirt.chunks[0].surface![2][3]).toBe(1);

    // Erase back to meadow (0)
    const erased = paintSurface(withDirt, {
      worldX: 5,
      worldZ: 5,
      radius: 0,
      materialId: 0,
    });
    expect(erased.chunks[0].surface![2][2]).toBe(0);
    expect(erased.chunks[0].surface![2][3]).toBe(1);
  });

  it("paints surface across chunk boundaries", () => {
    const map = addChunk(loadPublishedMapAsset(), 1, 0);
    const painted = paintSurface(map, {
      worldX: map.chunkSize,
      worldZ: map.chunkSize / 2,
      radius: 4,
      materialId: 2,
    });

    const leftChunk = painted.chunks.find((chunk) => chunk.id === "0:0");
    const rightChunk = painted.chunks.find((chunk) => chunk.id === "1:0");
    expect(leftChunk?.surface).toBeDefined();
    expect(rightChunk?.surface).toBeDefined();

    // Check cells near boundary in both chunks are cobblestone
    const row = Math.floor(painted.chunkResolution / 2);
    expect(leftChunk!.surface![row][painted.chunkResolution - 1]).toBe(2);
    expect(rightChunk!.surface![row][0]).toBe(2);
  });

  it("sculpts across chunk boundaries", () => {
    const map = addChunk(loadPublishedMapAsset(), 1, 0);
    const beforeLeft = JSON.stringify(map.chunks.find((chunk) => chunk.id === "0:0")?.heights);
    const beforeRight = JSON.stringify(map.chunks.find((chunk) => chunk.id === "1:0")?.heights);
    const sculpted = sculptTerrain(map, {
      worldX: map.chunkSize - 0.25,
      worldZ: map.chunkSize / 2,
      radius: 2,
      delta: 1,
      intensity: 2,
    });

    const leftChunk = sculpted.chunks.find((chunk) => chunk.id === "0:0");
    const rightChunk = sculpted.chunks.find((chunk) => chunk.id === "1:0");
    expect(JSON.stringify(leftChunk?.heights)).not.toBe(beforeLeft);
    expect(JSON.stringify(rightChunk?.heights)).not.toBe(beforeRight);
  });

  it("creates, updates, and deletes NPCs", () => {
    const map = loadPublishedMapAsset();
    const created = createNpcDefinition(map, {
      label: "Scout",
      position: { x: 4, y: 1, z: 4 },
    });

    expect(created.map.npcs).toHaveLength(3);
    expect(created.npc.label).toBe("Scout");

    const updated = updateNpcDefinition(created.map, created.npc.id, {
      behavior: { type: "wandering", radius: 6 },
      label: "Scout Prime",
    });
    expect(updated.npcs.at(-1)?.label).toBe("Scout Prime");
    expect(updated.npcs.at(-1)?.behavior.type).toBe("wandering");

    const deleted = deleteNpcDefinition(updated, created.npc.id);
    expect(deleted.npcs).toHaveLength(2);
  });

  it("edits patrol points and falls back to standing", () => {
    const map = loadPublishedMapAsset();
    const appended = appendPatrolPoint(map, "guide", { x: 8, y: 1, z: 8 });
    const guide = appended.npcs.find((npc) => npc.id === "guide");
    expect(guide?.behavior.type).toBe("patrol");

    const withoutFirst = removePatrolPoint(appended, "guide", 0);
    const downgraded = removePatrolPoint(withoutFirst, "guide", 0);
    expect(downgraded.npcs.find((npc) => npc.id === "guide")?.behavior.type).toBe("standing");
  });

  it("adds procedural chunks with seamless edge blending against modified neighbors", () => {
    // Raise the east and north borders of chunk 0:0 to create non-default heights to match
    let map = loadPublishedMapAsset();
    const res = map.chunkResolution;
    map = {
      ...map,
      chunks: map.chunks.map((c) => {
        if (c.id !== "0:0") {
          return c;
        }
        const heights = c.heights.map((row, r) => row.map((_, col) => 5 + r * 0.1 + col * 0.05));
        return { ...c, heights };
      }),
    };

    expect(() => addProceduralChunk(map, 0, 0, { biome: "mountains" })).toThrowError(
      /already exists/
    );

    const withEast = addProceduralChunk(map, 1, 0, {
      biome: "mountains",
      seed: 123,
      edgeBlendCells: 8,
    });
    expect(withEast.chunks).toHaveLength(2);
    expect(withEast.bounds.maxChunkX).toBe(1);

    const chunk00 = withEast.chunks.find((c) => c.id === "0:0")!;
    const chunk10 = withEast.chunks.find((c) => c.id === "1:0")!;
    for (let row = 0; row < res; row += 1) {
      expect(Math.abs(chunk00.heights[row][res - 1] - chunk10.heights[row][0])).toBeLessThanOrEqual(
        1e-4
      );
    }

    // Add chunk at (1, 1) after also adding (0, 1) so corner blending with 2 neighbors is exercised
    const withNorth = addProceduralChunk(withEast, 0, 1, {
      biome: "hills",
      seed: 456,
      edgeBlendCells: 8,
    });
    const withCorner = addProceduralChunk(withNorth, 1, 1, {
      biome: "plains",
      seed: 789,
      edgeBlendCells: 8,
    });

    const chunk10b = withCorner.chunks.find((c) => c.id === "1:0")!;
    const chunk01b = withCorner.chunks.find((c) => c.id === "0:1")!;
    const chunk11 = withCorner.chunks.find((c) => c.id === "1:1")!;

    for (let row = 0; row < res; row += 1) {
      expect(
        Math.abs(chunk01b.heights[row][res - 1] - chunk11.heights[row][0])
      ).toBeLessThanOrEqual(1e-4);
    }
    for (let col = 0; col < res; col += 1) {
      expect(
        Math.abs(chunk10b.heights[res - 1][col] - chunk11.heights[0][col])
      ).toBeLessThanOrEqual(1e-4);
    }
  });

  it("regenerates an existing procedural chunk with seamless neighbor edge blending", () => {
    let map = generateProceduralMap({
      chunkCountX: 2,
      chunkCountZ: 1,
      chunkResolution: 16,
      biome: "plains",
      seed: 101,
    });
    const res = map.chunkResolution;

    // Modify border of chunk 0:0 manually so regeneration must blend to the modified edge
    map = {
      ...map,
      chunks: map.chunks.map((c) => {
        if (c.id !== "0:0") {
          return c;
        }
        const heights = c.heights.map((row) => {
          const nextRow = [...row];
          nextRow[res - 1] = 12.5;
          return nextRow;
        });
        return { ...c, heights };
      }),
    };

    expect(() => regenerateProceduralChunk(map, "9:9")).toThrowError(/not found/);

    const regenerated = regenerateProceduralChunk(map, "1:0", {
      biome: "mountains",
      seed: 999,
      edgeBlendCells: 6,
    });
    const leftChunk = regenerated.chunks.find((c) => c.id === "0:0")!;
    const rightChunk = regenerated.chunks.find((c) => c.id === "1:0")!;

    for (let row = 0; row < res; row += 1) {
      expect(
        Math.abs(leftChunk.heights[row][res - 1] - rightChunk.heights[row][0])
      ).toBeLessThanOrEqual(1e-4);
    }
  });

  it("applies procedural brush across chunk boundaries for all blend modes, water, and surface", () => {
    const baseMap = generateProceduralMap({
      chunkCountX: 2,
      chunkCountZ: 1,
      chunkResolution: 16,
      chunkSize: 64,
      biome: "plains",
      seed: 11,
      carveRivers: false,
      waterLevel: 2.5,
      paintSurfaceMaterials: false,
    });

    const boundaryTarget = {
      worldX: 64,
      worldZ: 32,
      radius: 20,
      biome: "mountains" as const,
      seed: 77,
      strength: 1,
      worldSpace: true,
      updateWater: true,
      paintSurface: true,
    };

    // 1. add
    const added = applyProceduralBrush(baseMap, { ...boundaryTarget, blendMode: "add" });
    const addedLeft = added.chunks.find((c) => c.id === "0:0")!;
    const addedRight = added.chunks.find((c) => c.id === "1:0")!;
    const midRow = 8;
    expect(addedLeft.heights[midRow][15]).toBeGreaterThanOrEqual(
      baseMap.chunks[0].heights[midRow][15]
    );
    expect(
      Math.abs(addedLeft.heights[midRow][15] - addedRight.heights[midRow][0])
    ).toBeLessThanOrEqual(1e-4);
    expect(addedLeft.surface).toBeDefined();
    expect(addedRight.surface).toBeDefined();

    // 2. carve (with high waterLevel so carved cells become submerged)
    const carved = applyProceduralBrush(baseMap, {
      ...boundaryTarget,
      blendMode: "carve",
      strength: 1.5,
    });
    const carvedLeft = carved.chunks.find((c) => c.id === "0:0")!;
    const carvedRight = carved.chunks.find((c) => c.id === "1:0")!;
    expect(carvedLeft.heights[midRow][15]).toBeLessThanOrEqual(
      baseMap.chunks[0].heights[midRow][15]
    );
    expect(
      Math.abs(carvedLeft.heights[midRow][15] - carvedRight.heights[midRow][0])
    ).toBeLessThanOrEqual(1e-4);
    const hasUpdatedWater = carvedLeft.water.some((r, rIdx) =>
      r.some((w, cIdx) => w && carvedLeft.heights[rIdx][cIdx] <= carved.waterLevel)
    );
    expect(hasUpdatedWater).toBe(true);

    // 3. blend (local-space centered at brush hit)
    const blended = applyProceduralBrush(baseMap, {
      ...boundaryTarget,
      worldSpace: false,
      blendMode: "blend",
      strength: 0.75,
    });
    const blendedLeft = blended.chunks.find((c) => c.id === "0:0")!;
    const blendedRight = blended.chunks.find((c) => c.id === "1:0")!;
    expect(blendedLeft.heights[midRow][15]).not.toBe(baseMap.chunks[0].heights[midRow][15]);
    expect(
      Math.abs(blendedLeft.heights[midRow][15] - blendedRight.heights[midRow][0])
    ).toBeLessThanOrEqual(1e-4);

    // 4. max
    const maxed = applyProceduralBrush(baseMap, {
      ...boundaryTarget,
      blendMode: "max",
      strength: 1,
    });
    const maxedLeft = maxed.chunks.find((c) => c.id === "0:0")!;
    const maxedRight = maxed.chunks.find((c) => c.id === "1:0")!;
    expect(maxedLeft.heights[midRow][15]).toBeGreaterThanOrEqual(
      baseMap.chunks[0].heights[midRow][15]
    );
    expect(
      Math.abs(maxedLeft.heights[midRow][15] - maxedRight.heights[midRow][0])
    ).toBeLessThanOrEqual(1e-4);
  });
});
