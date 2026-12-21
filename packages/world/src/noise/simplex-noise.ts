import type { Noise2D } from "./noise-2d";
import { buildPermutation, SeededRandom } from "./seeded-random";

const SIMPLEX_F2 = 0.5 * (Math.sqrt(3) - 1);
const SIMPLEX_G2 = (3 - Math.sqrt(3)) / 6;
const GRAD_X = new Float64Array([1, -1, 1, -1, 1, -1, 0, 0]);
const GRAD_Y = new Float64Array([1, 1, -1, -1, 0, 0, 1, -1]);

/**
 * Deterministic 2D Simplex gradient noise generator returning values in `[-1, 1]`.
 */
export class SimplexNoise2D implements Noise2D {
  private readonly perm: Uint8Array;

  constructor(seed: number | string = 1337) {
    this.perm = buildPermutation(SeededRandom.hashSeed(seed));
  }

  public noise2D(x: number, y: number): number {
    const s = (x + y) * SIMPLEX_F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * SIMPLEX_G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);

    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;

    const x1 = x0 - i1 + SIMPLEX_G2;
    const y1 = y0 - j1 + SIMPLEX_G2;
    const x2 = x0 - 1.0 + 2.0 * SIMPLEX_G2;
    const y2 = y0 - 1.0 + 2.0 * SIMPLEX_G2;

    const ii = i & 255;
    const jj = j & 255;

    const n0 = this.cornerContribution(x0, y0, this.perm[(ii + this.perm[jj]) & 255]);
    const n1 = this.cornerContribution(
      x1,
      y1,
      this.perm[(ii + i1 + this.perm[(jj + j1) & 255]) & 255]
    );
    const n2 = this.cornerContribution(
      x2,
      y2,
      this.perm[(ii + 1 + this.perm[(jj + 1) & 255]) & 255]
    );

    return 70.0 * (n0 + n1 + n2);
  }

  private cornerContribution(dx: number, dy: number, permValue: number): number {
    let t = 0.5 - dx * dx - dy * dy;
    if (t <= 0) {
      return 0;
    }

    t *= t;
    const g = permValue & 7;
    return t * t * (GRAD_X[g] * dx + GRAD_Y[g] * dy);
  }
}
