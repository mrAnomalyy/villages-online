export const SURFACE_MATERIAL_COLORS: Record<number, [number, number, number, number]> = {
  0: [0.39, 0.55, 0.33, 1.0], // Grass: lush meadow green
  1: [0.55, 0.4, 0.25, 1.0], // Dirt: warm earthy brown
  2: [0.5, 0.5, 0.52, 1.0], // Cobblestone: stone paver grey
  3: [0.82, 0.74, 0.52, 1.0], // Sand: warm shoreline sand
  4: [0.32, 0.34, 0.36, 1.0], // Rock: mountain crag slate
};

function areExactRowsEqual<T>(leftRow: readonly T[], rightRow: readonly T[]): boolean {
  if (leftRow.length !== rightRow.length) {
    return false;
  }
  for (let col = 0; col < leftRow.length; col += 1) {
    if (leftRow[col] !== rightRow[col]) {
      return false;
    }
  }
  return true;
}

function areExactMatricesEqual<T>(
  left: readonly (readonly T[])[] | undefined,
  right: readonly (readonly T[])[] | undefined
): boolean {
  if (!left || !right || left.length !== right.length) {
    return false;
  }
  for (let row = 0; row < left.length; row += 1) {
    if (!areExactRowsEqual(left[row], right[row])) {
      return false;
    }
  }
  return true;
}

function readMatrixCell<T>(
  matrix: readonly (readonly T[])[] | undefined,
  row: number,
  col: number,
  fallback: T
): T {
  const rowValues = matrix?.[row];
  return rowValues ? (rowValues[col] ?? fallback) : fallback;
}

function areFallbackMatricesEqual<T>(
  left: readonly (readonly T[])[] | undefined,
  right: readonly (readonly T[])[] | undefined,
  fallback: T,
  size: number
): boolean {
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (readMatrixCell(left, row, col, fallback) !== readMatrixCell(right, row, col, fallback)) {
        return false;
      }
    }
  }
  return true;
}

export function areMatricesEqual<T>(
  left: readonly (readonly T[])[] | undefined,
  right: readonly (readonly T[])[] | undefined,
  fallback?: T,
  size?: number
): boolean {
  if (!left && !right) {
    return true;
  }
  if (fallback === undefined) {
    return areExactMatricesEqual(left, right);
  }
  const resolvedSize = size ?? left?.length ?? right?.length ?? 0;
  return areFallbackMatricesEqual(left, right, fallback, resolvedSize);
}
