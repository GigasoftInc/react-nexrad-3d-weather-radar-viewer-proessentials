import type { Grid } from './storm';

/** Numbers of one triangle in TriangleData: three corners with x, y and z, and one color. */
export const TRIANGLE_SIZE = 10;

/** A growing list of triangles. */
export class TriangleList {
  count = 0;
  floats: Float32Array<ArrayBuffer>;

  constructor(capacity = 1 << 16) {
    this.floats = new Float32Array(capacity * TRIANGLE_SIZE);
  }

  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const at = this.count * TRIANGLE_SIZE;
    if (at === this.floats.length) {
      const larger = new Float32Array(this.floats.length * 2);
      larger.set(this.floats);
      this.floats = larger;
    }
    const f = this.floats;
    f[at] = ax; f[at + 1] = ay; f[at + 2] = az;
    f[at + 3] = bx; f[at + 4] = by; f[at + 5] = bz;
    f[at + 6] = cx; f[at + 7] = cy; f[at + 8] = cz;
    this.count++;
  }
}

const OUTSIDE = -Infinity;

/**
 * The surface around all places that have at least a level, in km: x to the east, y up, z to the north. The color is left empty.
 * Surface nets: each cell that the surface crosses gets one corner, the mean of the places where it crosses the edges.
 */
export function buildSurface({ size: [width, depth, height], step, reach, values }: Grid, level: number) {
  // One more place all around, where there is nothing.
  const stride = width + 2, rows = depth + 2;
  let low = new Float32Array(stride * rows), high = new Float32Array(stride * rows);
  let points = new Float32Array(stride * rows * 3), pointsBelow = new Float32Array(stride * rows * 3);
  const list = new TriangleList(1 << 18), v = new Float64Array(8);

  function readLayer(z: number, layer: Float32Array) {
    layer.fill(OUTSIDE);
    if (z < 0 || z >= height) return;
    for (let y = 0; y < depth; y++) {
      const from = (z * depth + y) * width;
      layer.set(values.subarray(from, from + width), (y + 1) * stride + 1);
    }
  }

  function findPoints(z: number) {
    for (let y = 0; y <= depth; y++) {
      for (let x = 0; x <= width; x++) {
        const i = y * stride + x;
        v[0] = low[i]; v[1] = low[i + 1]; v[2] = low[i + stride]; v[3] = low[i + stride + 1];
        v[4] = high[i]; v[5] = high[i + 1]; v[6] = high[i + stride]; v[7] = high[i + stride + 1];
        let solid = 0;
        for (let c = 0; c < 8; c++) if (v[c] >= level) solid++;
        if (solid === 0 || solid === 8) continue;

        let sx = 0, sy = 0, sz = 0, crossings = 0;
        for (let c = 0; c < 8; c++) {
          for (let axis = 1; axis < 8; axis <<= 1) {
            if (c & axis) continue;
            const a = v[c], b = v[c | axis];
            if (a >= level === b >= level) continue;
            const t = a === OUTSIDE ? 1 : b === OUTSIDE ? 0 : (level - a) / (b - a);
            sx += (c & 1) + (axis === 1 ? t : 0);
            sy += (c >> 1 & 1) + (axis === 2 ? t : 0);
            sz += (c >> 2) + (axis === 4 ? t : 0);
            crossings++;
          }
        }
        points[i * 3] = (x - 1 + sx / crossings) * step[0] - reach;
        points[i * 3 + 1] = (z + sz / crossings) * step[2];
        points[i * 3 + 2] = (y - 1 + sy / crossings) * step[1] - reach;
      }
    }
  }

  /** Four corners as two triangles. Their order decides which side is lit, it is the outside. */
  function addSquare(solid: boolean, pa: Float32Array, a: number, pb: Float32Array, b: number, pc: Float32Array, c: number, pd: Float32Array, d: number) {
    if (!solid) {
      [pb, pd] = [pd, pb];
      [b, d] = [d, b];
    }
    a *= 3; b *= 3; c *= 3; d *= 3;
    list.add(pa[a], pa[a + 1], pa[a + 2], pb[b], pb[b + 1], pb[b + 2], pc[c], pc[c + 1], pc[c + 2]);
    list.add(pa[a], pa[a + 1], pa[a + 2], pc[c], pc[c + 1], pc[c + 2], pd[d], pd[d + 1], pd[d + 2]);
  }

  readLayer(-1, high);
  for (let z = -1; z < height; z++) {
    [low, high] = [high, low];
    [points, pointsBelow] = [pointsBelow, points];
    readLayer(z + 1, high);
    findPoints(z);
    const p = points, q = pointsBelow;
    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < stride - 1; x++) {
        const i = y * stride + x, solid = low[i] >= level;
        if (y > 0 && solid !== low[i + 1] >= level) addSquare(solid, p, i, p, i - stride, q, i - stride, q, i);
        if (x > 0 && solid !== low[i + stride] >= level) addSquare(solid, p, i, q, i, q, i - 1, p, i - 1);
        if (x > 0 && y > 0 && solid !== high[i] >= level) addSquare(solid, p, i, p, i - 1, p, i - 1 - stride, p, i - stride);
      }
    }
  }
  return list.floats.slice(0, list.count * TRIANGLE_SIZE);
}
