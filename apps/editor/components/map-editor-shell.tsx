"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { MapAsset, MapNpcDefinition, NpcBehavior, SurfaceMaterialId } from "@villages/shared";
import {
  SURFACE_MATERIAL_COBBLESTONE,
  SURFACE_MATERIAL_GRASS,
  SURFACE_MATERIALS,
} from "@villages/shared";
import {
  addChunk,
  addProceduralChunk,
  appendPatrolPoint,
  applyProceduralBrush,
  BIOME_PRESETS,
  canRedo,
  canUndo,
  createHistoryState,
  createNpcDefinition,
  deleteNpcDefinition,
  diffMapHeights,
  diffMapSurface,
  diffMapWater,
  getChunkById,
  getHeightAt,
  paintSurface,
  paintWater,
  pushTransaction,
  redo,
  regenerateProceduralChunk,
  removeChunk,
  removePatrolPoint,
  sculptTerrain,
  undo,
  updateNpcDefinition,
  type BiomeType,
  type HistoryState,
  type ProceduralBrushBlendMode,
} from "@villages/world";
import { EditorCanvas } from "./editor-canvas";
import { ProceduralBrushPanel } from "./procedural-brush-panel";
import { createRandomSeed, parseProceduralSeed, ProceduralMapModal } from "./procedural-map-modal";

type Mode = "chunk" | "terrain" | "water" | "surface" | "proc_brush" | "npc";

const MODE_ITEMS: ReadonlyArray<{ mode: Mode; label: string; hotkey: string }> = [
  { mode: "chunk", label: "chunk", hotkey: "C" },
  { mode: "terrain", label: "terrain", hotkey: "Q" },
  { mode: "water", label: "water", hotkey: "E" },
  { mode: "surface", label: "surface", hotkey: "R" },
  { mode: "proc_brush", label: "proc brush", hotkey: "B" },
  { mode: "npc", label: "npc", hotkey: "N" },
];

const BIOME_OPTIONS = Object.keys(BIOME_PRESETS) as BiomeType[];

type CloudMapItem = {
  id: string;
  name: string;
  owner_id: string | null;
  chunk_count?: number;
  chunkCount?: number;
  updated_at: string | Date;
};

const DEFAULT_MAP_ID = "starter-valley";
const CARDINAL_DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

type TerrainPick = {
  chunkId: string;
  row: number;
  column: number;
  localX: number;
  localZ: number;
  worldX: number;
  worldY: number;
  worldZ: number;
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

async function readJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const body = (await response.json()) as T & { message?: string };
  if (!response.ok) {
    throw new Error(body.message ?? "Request failed.");
  }
  return body;
}

function setNpcBehavior(npc: MapNpcDefinition, nextType: NpcBehavior["type"]): NpcBehavior {
  if (nextType === "standing") {
    return { type: "standing" };
  }

  if (nextType === "wandering") {
    return {
      type: "wandering",
      radius: npc.behavior.type === "wandering" ? npc.behavior.radius : 4,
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

// Caps the undo/redo stack depth to bound client memory usage during long editing sessions.
const MAX_UNDO_HISTORY_DEPTH = 50;

function getSurfaceMaterialName(id: SurfaceMaterialId): string {
  return SURFACE_MATERIALS.find((material) => material.id === id)?.name ?? "Surface";
}

type SurfaceMaterialPanelProps = {
  surfaceMaterial: SurfaceMaterialId;
  shiftPressed: boolean;
  brushRadius: number;
  surfaceOpacity: number;
  surfaceHardness: number;
  onSelectMaterial: (id: SurfaceMaterialId) => void;
  onBrushRadiusChange: (radius: number) => void;
  onOpacityChange: (opacity: number) => void;
  onHardnessChange: (hardness: number) => void;
};

function SurfaceMaterialPanel({
  surfaceMaterial,
  shiftPressed,
  brushRadius,
  surfaceOpacity,
  surfaceHardness,
  onSelectMaterial,
  onBrushRadiusChange,
  onOpacityChange,
  onHardnessChange,
}: SurfaceMaterialPanelProps) {
  return (
    <div className="compact-panel" data-testid="surface-panel">
      <div className="panel-row">
        <strong>Surface Materials</strong>
        <span className="meta">
          {shiftPressed ? "Meadow (Shift)" : getSurfaceMaterialName(surfaceMaterial)}
        </span>
      </div>
      <div className="surface-palette-grid">
        {SURFACE_MATERIALS.map((mat) => (
          <button
            key={mat.id}
            className="palette-button"
            data-active={!shiftPressed && surfaceMaterial === mat.id}
            data-testid={`surface-material-${mat.name.toLowerCase()}`}
            onClick={() => onSelectMaterial(mat.id)}
          >
            <span className="material-swatch" style={{ backgroundColor: mat.color }} />
            <span>{mat.name}</span>
          </button>
        ))}
      </div>
      <label>
        Brush Radius ({brushRadius})
        <input
          type="range"
          min="0"
          max="6"
          value={brushRadius}
          onChange={(event) => onBrushRadiusChange(Number(event.target.value))}
        />
      </label>
      <label>
        Opacity ({Math.round(surfaceOpacity * 100)}%)
        <input
          type="range"
          min="0.1"
          max="1.0"
          step="0.05"
          value={surfaceOpacity}
          onChange={(event) => onOpacityChange(Number(event.target.value))}
        />
      </label>
      <label>
        Hardness ({Math.round(surfaceHardness * 100)}%)
        <input
          type="range"
          min="0.1"
          max="1.0"
          step="0.05"
          value={surfaceHardness}
          onChange={(event) => onHardnessChange(Number(event.target.value))}
        />
      </label>
      <p className="meta">
        {shiftPressed
          ? "Shift held: Erasing to meadow."
          : "Hold `Shift` or select Grass to erase to meadow."}
      </p>
    </div>
  );
}

export function MapEditorShell() {
  const [map, setMap] = useState<MapAsset | null>(null);
  const [selectedChunkId, setSelectedChunkId] = useState<string | null>(null);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("chunk");
  const [brushRadius, setBrushRadius] = useState(1);
  const [brushIntensity, setBrushIntensity] = useState(1);
  const [terrainDelta, setTerrainDelta] = useState<1 | -1>(1);
  const [paintWaterValue, setPaintWaterValue] = useState(true);
  const [npcClickMode, setNpcClickMode] = useState<"move" | "patrol">("move");
  const [surfaceMaterial, setSurfaceMaterial] = useState<SurfaceMaterialId>(
    SURFACE_MATERIAL_COBBLESTONE
  );
  const [surfaceOpacity, setSurfaceOpacity] = useState(1);
  const [surfaceHardness, setSurfaceHardness] = useState(1);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [status, setStatus] = useState("Loading published map...");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cameraHeading, setCameraHeading] = useState(0);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);
  const [mapsModalOpen, setMapsModalOpen] = useState(false);
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [chunkSource, setChunkSource] = useState<"flat" | "procedural">("flat");
  const [chunkBiome, setChunkBiome] = useState<BiomeType>("mixed");
  const [chunkSeed, setChunkSeed] = useState("1337");
  const [edgeBlendCells, setEdgeBlendCells] = useState(8);
  const [procBrushBiome, setProcBrushBiome] = useState<BiomeType>("hills");
  const [procBrushBlendMode, setProcBrushBlendMode] = useState<ProceduralBrushBlendMode>("add");
  const [procBrushRadius, setProcBrushRadius] = useState(16);
  const [procBrushStrength, setProcBrushStrength] = useState(0.45);
  const [procBrushSeed, setProcBrushSeed] = useState("1337");
  const [procBrushWorldSpace, setProcBrushWorldSpace] = useState(true);
  const [procBrushUpdateWater, setProcBrushUpdateWater] = useState(true);
  const [procBrushPaintSurface, setProcBrushPaintSurface] = useState(true);
  const [cloudMaps, setCloudMaps] = useState<CloudMapItem[]>([]);
  const [loadingMaps, setLoadingMaps] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [cloudSaving, setCloudSaving] = useState(false);
  const [history, setHistory] = useState<HistoryState>(createHistoryState(MAX_UNDO_HISTORY_DEPTH));
  const strokeStartMapRef = useRef<MapAsset | null>(null);
  const mapRef = useRef<MapAsset | null>(null);
  const historyRef = useRef<HistoryState>(history);
  mapRef.current = map;
  historyRef.current = history;

  const handleUndo = () => {
    if (!mapRef.current || !canUndo(historyRef.current)) {
      return;
    }
    const result = undo(mapRef.current, historyRef.current);
    if (result) {
      setMap(result.map);
      setHistory(result.state);
      setDirty(true);
      setStatus(`Undo: ${result.transaction.description ?? result.transaction.type}`);
    }
  };

  const handleRedo = () => {
    if (!mapRef.current || !canRedo(historyRef.current)) {
      return;
    }
    const result = redo(mapRef.current, historyRef.current);
    if (result) {
      setMap(result.map);
      setHistory(result.state);
      setDirty(true);
      setStatus(`Redo: ${result.transaction.description ?? result.transaction.type}`);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await readJson<MapAsset>(`/api/maps/${DEFAULT_MAP_ID}`);
        setMap(loaded);
        setSelectedChunkId(loaded.chunks[0]?.id ?? null);
        setSelectedNpcId(loaded.npcs[0]?.id ?? null);
        setStatus(`Loaded ${loaded.name}.`);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Map load failed.");
      }
    })();
  }, []);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        handleRedo();
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (event.shiftKey || event.key === "Shift") {
        setShiftPressed(true);
      }

      if (event.altKey || event.code === "AltLeft" || event.code === "AltRight") {
        setAltPressed(true);
      }

      if (event.repeat) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "c") {
        event.preventDefault();
        setMode("chunk");
      } else if (key === "q") {
        event.preventDefault();
        setMode("terrain");
      } else if (key === "e") {
        event.preventDefault();
        setMode("water");
      } else if (key === "r") {
        event.preventDefault();
        setMode("surface");
      } else if (key === "b") {
        event.preventDefault();
        setMode("proc_brush");
      } else if (key === "n") {
        event.preventDefault();
        setMode("npc");
      }
    };

    const keyup = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setSpacePressed(false);
      }
      if (!event.altKey && (event.code === "AltLeft" || event.code === "AltRight")) {
        setAltPressed(false);
      }
      if (
        !event.shiftKey &&
        (event.key === "Shift" || event.code === "ShiftLeft" || event.code === "ShiftRight")
      ) {
        setShiftPressed(false);
      }
    };

    const blur = () => {
      setSpacePressed(false);
      setAltPressed(false);
      setShiftPressed(false);
    };

    window.addEventListener("keydown", keydown, true);
    window.addEventListener("keyup", keyup, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("keyup", keyup, true);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const selectedChunk = useMemo(
    () => (map && selectedChunkId ? getChunkById(map, selectedChunkId) : null),
    [map, selectedChunkId]
  );
  const selectedNpc = useMemo(
    () => map?.npcs.find((npc) => npc.id === selectedNpcId) ?? null,
    [map, selectedNpcId]
  );
  const headingLabel = useMemo(() => {
    const segment = Math.round(cameraHeading / 45) % CARDINAL_DIRECTIONS.length;
    return CARDINAL_DIRECTIONS[segment];
  }, [cameraHeading]);
  const effectiveTerrainDelta = altPressed ? (terrainDelta === 1 ? -1 : 1) : terrainDelta;
  const effectiveProcBlendMode: ProceduralBrushBlendMode =
    altPressed && procBrushBlendMode === "add"
      ? "carve"
      : altPressed && procBrushBlendMode === "carve"
        ? "add"
        : procBrushBlendMode;

  const applyMapUpdate = (nextMap: MapAsset, nextStatus: string) => {
    setMap(nextMap);
    setDirty(true);
    setStatus(nextStatus);
  };

  const handleStrokeStart = () => {
    strokeStartMapRef.current = mapRef.current;
  };

  const handleStrokeEnd = () => {
    const before = strokeStartMapRef.current;
    const current = mapRef.current;
    strokeStartMapRef.current = null;
    if (!before || !current) {
      return;
    }

    if (mode === "terrain") {
      const changes = diffMapHeights(before, current);
      if (changes.length > 0) {
        const totalVertices = changes.reduce((acc, c) => acc + c.cells.length, 0);
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "sculpt_terrain",
            changes,
            description: `Sculpt terrain (${totalVertices} vertices)`,
          })
        );
      }
    } else if (mode === "water") {
      const changes = diffMapWater(before, current);
      if (changes.length > 0) {
        const totalCells = changes.reduce((acc, c) => acc + c.cells.length, 0);
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "paint_water",
            changes,
            description: `Paint water (${totalCells} cells)`,
          })
        );
      }
    } else if (mode === "surface") {
      const changes = diffMapSurface(before, current);
      if (changes.length > 0) {
        const totalCells = changes.reduce((acc, c) => acc + c.cells.length, 0);
        const targetMaterial = shiftPressed ? SURFACE_MATERIAL_GRASS : surfaceMaterial;
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "paint_surface",
            changes,
            description: `Paint ${getSurfaceMaterialName(targetMaterial)} (${totalCells} cells)`,
          })
        );
      }
    } else if (mode === "proc_brush") {
      const heightChanges = diffMapHeights(before, current);
      const waterChanges = diffMapWater(before, current);
      const surfaceChanges = diffMapSurface(before, current);
      if (heightChanges.length > 0 || waterChanges.length > 0 || surfaceChanges.length > 0) {
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "procedural_brush",
            heightChanges,
            waterChanges,
            surfaceChanges,
            description: `Procedural brush (${procBrushBiome}, ${effectiveProcBlendMode})`,
          })
        );
      }
    }
  };

  const handleTerrainPick = (pick: TerrainPick) => {
    if (!map) {
      return;
    }

    setSelectedChunkId(pick.chunkId);

    if (mode === "terrain") {
      applyMapUpdate(
        sculptTerrain(map, {
          worldX: pick.worldX,
          worldZ: pick.worldZ,
          radius: brushRadius,
          intensity: brushIntensity,
          delta: effectiveTerrainDelta,
        }),
        `${effectiveTerrainDelta > 0 ? "Raised" : "Lowered"} terrain at ${pick.chunkId}:${pick.column},${pick.row}.`
      );
      return;
    }

    if (mode === "water") {
      applyMapUpdate(
        paintWater(map, {
          worldX: pick.worldX,
          worldZ: pick.worldZ,
          radius: brushRadius,
          value: paintWaterValue,
        }),
        `${paintWaterValue ? "Painted" : "Cleared"} water at ${pick.chunkId}:${pick.column},${pick.row}.`
      );
      return;
    }

    if (mode === "surface") {
      const targetMaterial = shiftPressed ? SURFACE_MATERIAL_GRASS : surfaceMaterial;
      applyMapUpdate(
        paintSurface(map, {
          worldX: pick.worldX,
          worldZ: pick.worldZ,
          radius: brushRadius,
          materialId: targetMaterial,
          opacity: surfaceOpacity,
          hardness: surfaceHardness,
        }),
        `Painted ${getSurfaceMaterialName(targetMaterial)} at ${pick.chunkId}:${pick.column},${pick.row}.`
      );
      return;
    }

    if (mode === "proc_brush") {
      applyMapUpdate(
        applyProceduralBrush(map, {
          worldX: pick.worldX,
          worldZ: pick.worldZ,
          radius: procBrushRadius,
          biome: procBrushBiome,
          seed: parseProceduralSeed(procBrushSeed),
          blendMode: effectiveProcBlendMode,
          strength: procBrushStrength,
          worldSpace: procBrushWorldSpace,
          updateWater: procBrushUpdateWater,
          paintSurface: procBrushPaintSurface,
        }),
        `Applied ${procBrushBiome} brush (${effectiveProcBlendMode}) at ${pick.worldX.toFixed(1)}, ${pick.worldZ.toFixed(1)}.`
      );
      return;
    }

    if (mode === "npc") {
      const snappedPosition = {
        x: pick.worldX,
        y: getHeightAt(map, pick.worldX, pick.worldZ) + 1,
        z: pick.worldZ,
      };

      if (!selectedNpcId) {
        const created = createNpcDefinition(map, {
          position: snappedPosition,
          label: `NPC ${map.npcs.length + 1}`,
        });
        setSelectedNpcId(created.npc.id);
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "npc_mutate",
            newNpc: created.npc,
            description: `Create ${created.npc.label}`,
          })
        );
        applyMapUpdate(created.map, `Created ${created.npc.label}.`);
        return;
      }

      if (npcClickMode === "patrol") {
        const oldNpc = selectedNpc;
        const nextMap = appendPatrolPoint(map, selectedNpcId, snappedPosition);
        const updatedNpc = nextMap.npcs.find((n) => n.id === selectedNpcId);
        if (oldNpc && updatedNpc) {
          setHistory((prev) =>
            pushTransaction(prev, {
              type: "npc_mutate",
              oldNpc,
              newNpc: updatedNpc,
              description: `Add patrol point for ${oldNpc.label}`,
            })
          );
        }
        applyMapUpdate(nextMap, `Added patrol point for ${selectedNpc?.label ?? selectedNpcId}.`);
        return;
      }

      const oldNpc = selectedNpc;
      const nextMap = updateNpcDefinition(map, selectedNpcId, { position: snappedPosition });
      const updatedNpc = nextMap.npcs.find((n) => n.id === selectedNpcId);
      if (oldNpc && updatedNpc) {
        setHistory((prev) =>
          pushTransaction(prev, {
            type: "npc_mutate",
            oldNpc,
            newNpc: updatedNpc,
            description: `Move ${oldNpc.label}`,
          })
        );
      }
      applyMapUpdate(nextMap, `Moved ${selectedNpc?.label ?? selectedNpcId}.`);
      return;
    }

    setStatus(`Selected chunk ${pick.chunkId}.`);
  };

  const handleChunkExpansion = (dx: number, dz: number) => {
    if (!map || !selectedChunk) {
      return;
    }
    const targetX = selectedChunk.x + dx;
    const targetZ = selectedChunk.z + dz;
    const targetId = `${targetX}:${targetZ}`;
    if (
      map.chunks.some(
        (chunk) => chunk.id === targetId || (chunk.x === targetX && chunk.z === targetZ)
      )
    ) {
      setSelectedChunkId(targetId);
      setStatus(`Selected existing chunk ${targetId}.`);
      return;
    }

    const before = map;
    const next =
      chunkSource === "procedural"
        ? addProceduralChunk(map, targetX, targetZ, {
            biome: chunkBiome,
            seed: parseProceduralSeed(chunkSeed),
            waterLevel: map.waterLevel,
            edgeBlendCells,
            paintSurfaceMaterials: true,
          })
        : addChunk(map, targetX, targetZ);
    const added = next.chunks.find((chunk) => chunk.x === targetX && chunk.z === targetZ);
    if (added) {
      setHistory((prev) =>
        pushTransaction(prev, {
          type: "add_chunk",
          chunk: added,
          previousBounds: before.bounds,
          newBounds: next.bounds,
          description:
            chunkSource === "procedural"
              ? `Add procedural chunk ${added.id} (${chunkBiome})`
              : `Add chunk ${added.id}`,
        })
      );
    }
    setSelectedChunkId(targetId);
    applyMapUpdate(
      next,
      chunkSource === "procedural"
        ? `Added procedural chunk ${targetId} (${chunkBiome}).`
        : `Added flat chunk ${targetId}.`
    );
  };

  const handleRegenerateChunk = () => {
    if (!map || !selectedChunk) {
      return;
    }
    const oldChunk = selectedChunk;
    const next = regenerateProceduralChunk(map, selectedChunk.id, {
      biome: chunkBiome,
      seed: parseProceduralSeed(chunkSeed),
      waterLevel: map.waterLevel,
      edgeBlendCells,
      paintSurfaceMaterials: true,
    });
    const newChunk = getChunkById(next, selectedChunk.id);
    if (newChunk) {
      setHistory((prev) =>
        pushTransaction(prev, {
          type: "replace_chunk",
          oldChunk,
          newChunk,
          description: `Regenerate chunk ${selectedChunk.id} (${chunkBiome})`,
        })
      );
    }
    applyMapUpdate(next, `Regenerated chunk ${selectedChunk.id} (${chunkBiome}).`);
  };

  const handleGenerateMap = (nextMap: MapAsset, meta: { seed: string; biome: BiomeType }) => {
    setMap(nextMap);
    setHistory(createHistoryState(MAX_UNDO_HISTORY_DEPTH));
    strokeStartMapRef.current = null;
    setSelectedChunkId(nextMap.chunks[0]?.id ?? null);
    setSelectedNpcId(null);
    setChunkSeed(meta.seed);
    setChunkBiome(meta.biome);
    setDirty(true);
    setGenerateModalOpen(false);
    setStatus(`Generated ${nextMap.name} (${nextMap.chunks.length} chunks).`);
  };

  const handleChunkRemoval = () => {
    if (!map || !selectedChunkId || map.chunks.length <= 1) {
      return;
    }
    const chunkToRemove = map.chunks.find((chunk) => chunk.id === selectedChunkId);
    if (!chunkToRemove) {
      return;
    }
    const before = map;
    const next = removeChunk(map, selectedChunkId);
    setHistory((prev) =>
      pushTransaction(prev, {
        type: "remove_chunk",
        chunk: chunkToRemove,
        previousBounds: before.bounds,
        newBounds: next.bounds,
        description: `Remove chunk ${selectedChunkId}`,
      })
    );
    setSelectedChunkId(next.chunks[0]?.id ?? null);
    applyMapUpdate(next, `Removed chunk ${selectedChunkId}.`);
  };

  const handleCreateNpc = () => {
    if (!map) {
      return;
    }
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
      : { x: 8, y: 1, z: 8 };
    const created = createNpcDefinition(map, { position });
    setSelectedNpcId(created.npc.id);
    setMode("npc");
    setHistory((prev) =>
      pushTransaction(prev, {
        type: "npc_mutate",
        newNpc: created.npc,
        description: `Create ${created.npc.label}`,
      })
    );
    applyMapUpdate(created.map, `Created ${created.npc.label}.`);
  };

  const handleSave = async (action: "save" | "publish") => {
    if (!map) {
      return;
    }

    setSaving(true);
    try {
      const response = await readJson<{ map: MapAsset; action: string }>(`/api/maps/${map.mapId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ map, action }),
      });
      setMap(response.map);
      setDirty(false);
      setStatus(
        action === "publish" ? "Published map asset. Restart realms to apply." : "Saved map asset."
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Map save failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenMapsModal = async () => {
    setMapsModalOpen(true);
    setLoadingMaps(true);
    setMapsError(null);
    try {
      const list = await readJson<CloudMapItem[]>("/api/maps");
      setCloudMaps(list);
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : "Failed to load cloud maps.");
    } finally {
      setLoadingMaps(false);
    }
  };

  const handleRefreshMaps = async () => {
    setLoadingMaps(true);
    setMapsError(null);
    try {
      const list = await readJson<CloudMapItem[]>("/api/maps");
      setCloudMaps(list);
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : "Failed to load cloud maps.");
    } finally {
      setLoadingMaps(false);
    }
  };

  const handleOpenMapAsset = async (mapId: string) => {
    try {
      setStatus(`Loading map ${mapId}...`);
      const loaded = await readJson<MapAsset>(`/api/maps/${mapId}`);
      setMap(loaded);
      setHistory(createHistoryState(MAX_UNDO_HISTORY_DEPTH));
      strokeStartMapRef.current = null;
      setSelectedChunkId(loaded.chunks[0]?.id ?? null);
      setSelectedNpcId(loaded.npcs[0]?.id ?? null);
      setDirty(false);
      setStatus(`Loaded ${loaded.name} (${mapId}).`);
      setMapsModalOpen(false);
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : "Failed to open map.");
    }
  };

  const handleSaveToCloud = async () => {
    if (!map) {
      return;
    }
    setCloudSaving(true);
    setStatus("Saving map to cloud...");
    try {
      await readJson<{ success: boolean; mapId: string }>("/api/maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ map }),
      });
      setDirty(false);
      setStatus(`Saved ${map.name} to cloud.`);
      const list = await readJson<CloudMapItem[]>("/api/maps");
      setCloudMaps(list);
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : "Cloud save failed.");
    } finally {
      setCloudSaving(false);
    }
  };

  if (!map) {
    return (
      <main className="editor-page">
        <section className="loading-card">{status}</section>
      </main>
    );
  }

  return (
    <main className="editor-page">
      <section className="canvas-panel canvas-panel-full">
        <div className="floating-toolbar" data-collapsed={controlsCollapsed}>
          <div className="floating-toolbar-head">
            <div>
              <p className="eyebrow">Internal World Tools</p>
              <strong>Villages Editor</strong>
            </div>
            <div className="toolbar-actions">
              <button
                type="button"
                className="secondary-button"
                data-testid="open-generate-map"
                onClick={() => setGenerateModalOpen(true)}
              >
                Generate Map
              </button>
              <button
                type="button"
                className="secondary-button"
                data-testid="cloud-maps-button"
                onClick={() => void handleOpenMapsModal()}
              >
                Maps
              </button>
              <button
                className="secondary-button"
                onClick={() => setControlsCollapsed((value) => !value)}
              >
                {controlsCollapsed ? "Expand" : "Collapse"}
              </button>
              <button
                className="secondary-button"
                disabled={saving}
                onClick={() => void handleSave("save")}
              >
                Save
              </button>
              <button
                className="primary-button"
                disabled={saving}
                onClick={() => void handleSave("publish")}
              >
                Publish
              </button>
            </div>
          </div>
          <div className="history-toolbar-row">
            <button
              className="history-button"
              data-testid="undo-button"
              disabled={!canUndo(history)}
              onClick={handleUndo}
              title="Undo (⌘Z / Ctrl+Z)"
            >
              <span>↶</span> Undo{" "}
              {history.undoStack.length > 0 ? `(${history.undoStack.length})` : ""}
            </button>
            <button
              className="history-button"
              data-testid="redo-button"
              disabled={!canRedo(history)}
              onClick={handleRedo}
              title="Redo (⇧⌘Z / Ctrl+Y)"
            >
              <span>↷</span> Redo{" "}
              {history.redoStack.length > 0 ? `(${history.redoStack.length})` : ""}
            </button>
          </div>
          <p className="toolbar-status">{status}</p>
          {!controlsCollapsed ? (
            <div className="floating-toolbar-body">
              <div className="compact-panel">
                <div className="panel-row">
                  <strong>Tools</strong>
                  <span className="meta">{dirty ? "Unsaved" : "Saved"}</span>
                </div>
                <div className="mode-grid">
                  {MODE_ITEMS.map(({ mode: nextMode, label, hotkey }) => (
                    <button
                      key={nextMode}
                      type="button"
                      className="mode-button"
                      data-active={mode === nextMode}
                      data-testid={`mode-${nextMode}`}
                      onClick={() => setMode(nextMode)}
                    >
                      <span>{label}</span>
                      <small>{hotkey}</small>
                    </button>
                  ))}
                </div>
              </div>

              {mode === "surface" ? (
                <SurfaceMaterialPanel
                  surfaceMaterial={surfaceMaterial}
                  shiftPressed={shiftPressed}
                  brushRadius={brushRadius}
                  surfaceOpacity={surfaceOpacity}
                  surfaceHardness={surfaceHardness}
                  onSelectMaterial={setSurfaceMaterial}
                  onBrushRadiusChange={setBrushRadius}
                  onOpacityChange={setSurfaceOpacity}
                  onHardnessChange={setSurfaceHardness}
                />
              ) : null}

              {mode === "proc_brush" ? (
                <ProceduralBrushPanel
                  biome={procBrushBiome}
                  blendMode={procBrushBlendMode}
                  effectiveBlendMode={effectiveProcBlendMode}
                  altPressed={altPressed}
                  radius={procBrushRadius}
                  strength={procBrushStrength}
                  seed={procBrushSeed}
                  worldSpace={procBrushWorldSpace}
                  updateWater={procBrushUpdateWater}
                  paintSurface={procBrushPaintSurface}
                  onBiomeChange={setProcBrushBiome}
                  onBlendModeChange={setProcBrushBlendMode}
                  onRadiusChange={setProcBrushRadius}
                  onStrengthChange={setProcBrushStrength}
                  onSeedChange={setProcBrushSeed}
                  onWorldSpaceChange={setProcBrushWorldSpace}
                  onUpdateWaterChange={setProcBrushUpdateWater}
                  onPaintSurfaceChange={setProcBrushPaintSurface}
                />
              ) : null}

              <div className="compact-panel">
                <div className="panel-row">
                  <strong>Chunk</strong>
                  <span className="meta">{selectedChunkId ?? "none"}</span>
                </div>
                <div className="segmented">
                  <button
                    type="button"
                    data-active={chunkSource === "flat"}
                    data-testid="chunk-source-flat"
                    onClick={() => setChunkSource("flat")}
                  >
                    Flat
                  </button>
                  <button
                    type="button"
                    data-active={chunkSource === "procedural"}
                    data-testid="chunk-source-procedural"
                    onClick={() => setChunkSource("procedural")}
                  >
                    Procedural
                  </button>
                </div>
                {chunkSource === "procedural" ? (
                  <div className="proc-chunk-controls">
                    <label>
                      Biome
                      <select
                        value={chunkBiome}
                        data-testid="chunk-proc-biome"
                        onChange={(event) => setChunkBiome(event.target.value as BiomeType)}
                      >
                        {BIOME_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Seed
                      <div className="proc-seed-row">
                        <input
                          type="text"
                          value={chunkSeed}
                          data-testid="chunk-proc-seed"
                          onChange={(event) => setChunkSeed(event.target.value)}
                        />
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => setChunkSeed(createRandomSeed())}
                        >
                          Randomize
                        </button>
                      </div>
                    </label>
                    <label>
                      Edge Blend ({edgeBlendCells} cells)
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={1}
                        value={edgeBlendCells}
                        data-testid="chunk-edge-blend"
                        onChange={(event) => setEdgeBlendCells(Number(event.target.value))}
                      />
                    </label>
                  </div>
                ) : null}
                <div className="chunk-grid">
                  <button
                    type="button"
                    disabled={!selectedChunk}
                    onClick={() => handleChunkExpansion(0, -1)}
                  >
                    North
                  </button>
                  <button
                    type="button"
                    disabled={!selectedChunk}
                    onClick={() => handleChunkExpansion(-1, 0)}
                  >
                    West
                  </button>
                  <button
                    type="button"
                    disabled={!selectedChunk}
                    onClick={() => handleChunkExpansion(1, 0)}
                  >
                    East
                  </button>
                  <button
                    type="button"
                    disabled={!selectedChunk}
                    onClick={() => handleChunkExpansion(0, 1)}
                  >
                    South
                  </button>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  data-testid="regenerate-chunk"
                  disabled={!selectedChunk}
                  onClick={handleRegenerateChunk}
                >
                  Regenerate Chunk
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={!selectedChunk || map.chunks.length <= 1}
                  onClick={handleChunkRemoval}
                >
                  Remove
                </button>
              </div>

              <div className="compact-panel">
                <div className="panel-row">
                  <strong>Brush</strong>
                  <span className="meta">{spacePressed ? "Panning" : "Editing"}</span>
                </div>
                <label>
                  Radius
                  <input
                    type="range"
                    min="0"
                    max="4"
                    value={brushRadius}
                    onChange={(event) => setBrushRadius(Number(event.target.value))}
                  />
                </label>
                <label>
                  Intensity
                  <input
                    type="range"
                    min="1"
                    max="4"
                    value={brushIntensity}
                    onChange={(event) => setBrushIntensity(Number(event.target.value))}
                  />
                </label>
                <div className="segmented">
                  <button data-active={terrainDelta === 1} onClick={() => setTerrainDelta(1)}>
                    Raise
                  </button>
                  <button data-active={terrainDelta === -1} onClick={() => setTerrainDelta(-1)}>
                    Lower
                  </button>
                </div>
                <p className="meta">
                  Hold `Alt` to invert temporarily.{" "}
                  {effectiveTerrainDelta > 0 ? "Currently raising." : "Currently lowering."}
                </p>
                <div className="segmented">
                  <button data-active={paintWaterValue} onClick={() => setPaintWaterValue(true)}>
                    Paint Water
                  </button>
                  <button data-active={!paintWaterValue} onClick={() => setPaintWaterValue(false)}>
                    Clear Water
                  </button>
                </div>
              </div>

              <div className="compact-panel">
                <div className="panel-row">
                  <strong>NPCs</strong>
                  <button onClick={handleCreateNpc}>New</button>
                </div>
                <div className="npc-list npc-list-compact">
                  {map.npcs.map((npc) => (
                    <button
                      key={npc.id}
                      className="npc-row"
                      data-active={selectedNpcId === npc.id}
                      onClick={() => {
                        setSelectedNpcId(npc.id);
                        setMode("npc");
                      }}
                    >
                      <span>{npc.label}</span>
                      <small>{npc.behavior.type}</small>
                    </button>
                  ))}
                </div>
                {selectedNpc ? (
                  <div className="npc-editor">
                    <label>
                      Label
                      <input
                        value={selectedNpc.label}
                        onChange={(event) =>
                          applyMapUpdate(
                            updateNpcDefinition(map, selectedNpc.id, {
                              label: event.target.value,
                            }),
                            `Renamed ${selectedNpc.id}.`
                          )
                        }
                      />
                    </label>
                    <label>
                      Behavior
                      <select
                        value={selectedNpc.behavior.type}
                        onChange={(event) =>
                          applyMapUpdate(
                            updateNpcDefinition(map, selectedNpc.id, {
                              behavior: setNpcBehavior(
                                selectedNpc,
                                event.target.value as NpcBehavior["type"]
                              ),
                            }),
                            `Changed ${selectedNpc.label} behavior.`
                          )
                        }
                      >
                        <option value="standing">standing</option>
                        <option value="patrol">patrol</option>
                        <option value="wandering">wandering</option>
                      </select>
                    </label>
                    {selectedNpc.behavior.type === "wandering" ? (
                      <label>
                        Radius
                        <input
                          type="number"
                          min="1"
                          max="20"
                          value={selectedNpc.behavior.radius}
                          onChange={(event) =>
                            applyMapUpdate(
                              updateNpcDefinition(map, selectedNpc.id, {
                                behavior: {
                                  type: "wandering",
                                  radius: Number(event.target.value),
                                },
                              }),
                              `Updated ${selectedNpc.label} wander radius.`
                            )
                          }
                        />
                      </label>
                    ) : null}
                    <div className="segmented">
                      <button
                        data-active={npcClickMode === "move"}
                        onClick={() => setNpcClickMode("move")}
                      >
                        Move
                      </button>
                      <button
                        data-active={npcClickMode === "patrol"}
                        onClick={() => setNpcClickMode("patrol")}
                      >
                        Patrol
                      </button>
                    </div>
                    {selectedNpc.behavior.type === "patrol" ? (
                      <div className="point-list">
                        {selectedNpc.behavior.points.map((point, index) => (
                          <div key={`${point.x}-${point.z}-${index}`} className="point-row">
                            <span>
                              {index + 1}. {point.x.toFixed(1)}, {point.z.toFixed(1)}
                            </span>
                            <button
                              onClick={() =>
                                applyMapUpdate(
                                  removePatrolPoint(map, selectedNpc.id, index),
                                  `Removed patrol point ${index + 1}.`
                                )
                              }
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <button
                      className="danger-button"
                      onClick={() => {
                        const oldNpc = selectedNpc;
                        const nextMap = deleteNpcDefinition(map, selectedNpc.id);
                        if (oldNpc) {
                          setHistory((prev) =>
                            pushTransaction(prev, {
                              type: "npc_mutate",
                              oldNpc,
                              description: `Delete ${oldNpc.label}`,
                            })
                          );
                        }
                        applyMapUpdate(nextMap, `Deleted ${selectedNpc.label}.`);
                        setSelectedNpcId(
                          map.npcs.find((npc) => npc.id !== selectedNpc.id)?.id ?? null
                        );
                      }}
                    >
                      Delete NPC
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="compact-panel hotkey-panel">
                <strong>Hotkeys</strong>
                <div className="hotkey-grid">
                  <span>`Q` terrain</span>
                  <span>`E` water</span>
                  <span>`R` surface</span>
                  <span>`B` proc brush</span>
                  <span>`C` chunks</span>
                  <span>`N` NPC</span>
                  <span>`WASD` pan</span>
                  <span>`Space` pan</span>
                  <span>`Alt` invert</span>
                  <span>`Shift` erase</span>
                  <span>`⌘Z` undo</span>
                  <span>`⇧⌘Z` redo</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="compass-overlay" aria-live="polite">
          <div
            className="compass-ring"
            style={{ "--compass-rotation": `${-cameraHeading}deg` } as CSSProperties}
          >
            <span className="compass-mark compass-mark-n">N</span>
            <span className="compass-mark compass-mark-e">E</span>
            <span className="compass-mark compass-mark-s">S</span>
            <span className="compass-mark compass-mark-w">W</span>
            <span className="compass-needle" />
          </div>
          <div className="compass-readout">
            <strong>{headingLabel}</strong>
            <span>{Math.round(cameraHeading)}°</span>
          </div>
        </div>

        <EditorCanvas
          map={map}
          mode={mode}
          brushRadius={mode === "proc_brush" ? procBrushRadius : brushRadius}
          surfaceMaterial={shiftPressed ? SURFACE_MATERIAL_GRASS : surfaceMaterial}
          selectedChunkId={selectedChunkId}
          selectedNpcId={selectedNpcId}
          spacePressed={spacePressed}
          onTerrainPick={handleTerrainPick}
          onNpcPick={(npcId) => {
            setSelectedNpcId(npcId);
            setMode("npc");
            setStatus(`Selected NPC ${npcId}.`);
          }}
          onCameraHeadingChange={setCameraHeading}
          onStrokeStart={handleStrokeStart}
          onStrokeEnd={handleStrokeEnd}
        />

        <div className="legend legend-overlay">
          <span>Hold left mouse to keep painting. Mouse wheel only zooms the canvas.</span>
          <span>
            `WASD` pans anytime. `Space` + drag also pans. NPC mode still clicks to move or add
            patrol points.
          </span>
        </div>

        <ProceduralMapModal
          open={generateModalOpen}
          dirty={dirty}
          onClose={() => setGenerateModalOpen(false)}
          onGenerate={handleGenerateMap}
        />

        {mapsModalOpen ? (
          <div
            className="modal-backdrop"
            data-testid="cloud-maps-modal"
            onClick={() => setMapsModalOpen(false)}
          >
            <div className="cloud-maps-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <p className="eyebrow">World Persistence</p>
                  <h2>Cloud Maps Browser</h2>
                </div>
                <button
                  type="button"
                  className="close-button"
                  data-testid="close-maps-modal-button"
                  onClick={() => setMapsModalOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div className="modal-toolbar">
                <button
                  type="button"
                  className="primary-button"
                  data-testid="save-to-cloud-button"
                  disabled={cloudSaving}
                  onClick={() => void handleSaveToCloud()}
                >
                  {cloudSaving ? "Saving..." : "Save to Cloud"}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void handleRefreshMaps()}
                >
                  Refresh
                </button>
              </div>

              <div className="modal-content-area">
                {loadingMaps ? (
                  <div className="modal-status">Fetching cloud maps...</div>
                ) : mapsError ? (
                  <div className="error-box">{mapsError}</div>
                ) : cloudMaps.length === 0 ? (
                  <div className="modal-status">No saved cloud maps found.</div>
                ) : (
                  <div className="map-card-grid">
                    {cloudMaps.map((item) => {
                      const chunkCount = item.chunkCount ?? item.chunk_count ?? 1;
                      const dateStr = item.updated_at
                        ? new Date(item.updated_at).toLocaleDateString()
                        : "Recently";

                      return (
                        <div key={item.id} className="map-card" data-testid={`map-card-${item.id}`}>
                          <div className="map-card-body">
                            <strong>{item.name}</strong>
                            <span className="map-card-id">{item.id}</span>
                            <div className="map-card-meta">
                              <span>
                                {chunkCount} {chunkCount === 1 ? "chunk" : "chunks"}
                              </span>
                              <span>Modified: {dateStr}</span>
                            </div>
                          </div>
                          <div className="map-card-actions">
                            <button
                              type="button"
                              className="primary-button"
                              data-testid={`open-map-${item.id}`}
                              onClick={() => void handleOpenMapAsset(item.id)}
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
