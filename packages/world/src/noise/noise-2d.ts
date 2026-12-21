/**
 * Deterministic 2D procedural noise source returning values in `[-1, 1]`.
 */
export interface Noise2D {
  noise2D(x: number, y: number): number;
}
