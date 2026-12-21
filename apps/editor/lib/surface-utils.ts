import { SURFACE_MATERIALS } from "@villages/shared";

/**
 * Returns the human-readable display name for a surface material ID.
 */
export function getSurfaceMaterialName(id: number): string {
  return SURFACE_MATERIALS.find((material) => material.id === id)?.name ?? "Surface";
}
