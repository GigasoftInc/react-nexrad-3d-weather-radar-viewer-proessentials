import { beamHeight, direction, NOTHING, type Layer } from './geometry';

/** Evenly spaced values: first to the east, then to the north, then up. */
export interface Grid {
  size: [number, number, number];
  /** Km from cell to cell. */
  step: [number, number, number];
  /** Km from the radar to the first and to the last cell. */
  reach: number;
  values: Float32Array;
}

/** Stands for a place without an echo, so far below rain that a surface ends near the last echo. */
const EMPTY = -20;
/** Km. */
const STEP = 1, STEP_UP = 0.5, TOP = 18;
/** The beam is one degree wide, so the highest one also stands for the air a bit above its middle. */
const HALF_BEAM = 0.5;

/**
 * The air above the radar as a block of cells. Between two turns of the antenna the values are mixed, below the lowest one they go down to the ground.
 */
export function fillGrid(layers: Layer[]): Grid {
  // Without a second turn above it there is no height.
  const reach = Math.min(200, Math.floor(layers[Math.min(1, layers.length - 1)].reach));
  const across = Math.round(reach * 2 / STEP) + 1, up = TOP / STEP_UP + 1, cells = across * across;
  const values = new Float32Array(cells * up).fill(EMPTY);
  const distances = new Float32Array(cells), directions = new Float32Array(cells);
  for (let i = 0; i < cells; i++) {
    const x = i % across * STEP - reach, y = Math.floor(i / across) * STEP - reach;
    distances[i] = Math.hypot(x, y);
    directions[i] = direction(x, y);
  }

  const fields = layers.map(layer => {
    const field = new Float32Array(cells).fill(EMPTY);
    for (let i = 0; i < cells; i++) {
      if (distances[i] > reach) continue;
      // The mean along the beam, because a cell is longer than a gate.
      let sum = 0;
      for (let part = -1; part <= 1; part++) {
        const value = layer.at(distances[i] + part * STEP / 3, directions[i]);
        sum += value === NOTHING ? EMPTY : value;
      }
      field[i] = sum / 3;
    }
    return smooth(field, across);
  });

  const heights = new Float64Array(layers.length), highest = layers[layers.length - 1].elevation + HALF_BEAM;
  for (let i = 0; i < cells; i++) {
    if (distances[i] > reach || fields.every(field => field[i] === EMPTY)) continue;
    layers.forEach((layer, k) => { heights[k] = beamHeight(distances[i], layer.elevation); });
    const last = Math.min(beamHeight(distances[i], highest), TOP);
    for (let level = 0, k = 0; level * STEP_UP <= last; level++) {
      const height = level * STEP_UP;
      while (k < layers.length - 1 && heights[k + 1] < height) k++;
      const value = fields[k][i];
      values[level * cells + i] = height <= heights[0] || k === layers.length - 1
        ? value
        : value + (fields[k + 1][i] - value) * (height - heights[k]) / (heights[k + 1] - heights[k]);
    }
  }
  return { size: [across, across, up], step: [STEP, STEP, STEP_UP], reach, values };
}

/** A good first look: the level in dBZ for the surface, and a line from west to east through the strongest rain. */
export function findView({ size: [across, deep], step, reach, values }: Grid) {
  const levels = [15, 20, 25, 30, 35, 40, 45, 50], counts = levels.map(() => 0), cells = across * deep;
  const sums = new Float32Array(cells);
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    for (let k = 0; k < levels.length && value >= levels[k]; k++) counts[k]++;
    if (value > 10) sums[i % cells] += (value - 10) ** 2;
  }
  // The core of the storm, and still enough of it.
  const level = Math.max(...levels.filter((_, k) => k === 0 || (counts[k] > 0 && counts[k] >= counts[0] * 0.15)));

  // The strongest place of 9 x 9 km, not too far away for many beams.
  let best = 0, x = 0, y = 0;
  for (let row = 4; row < deep - 4; row += 3) {
    for (let column = 4; column < across - 4; column += 3) {
      const east = column * step[0] - reach, north = row * step[1] - reach;
      if (Math.hypot(east, north) > reach * 0.7) continue;
      let sum = 0;
      for (let k = 0; k < 81; k++) sum += sums[(row - 4 + Math.floor(k / 9)) * across + column - 4 + k % 9];
      if (sum > best) [best, x, y] = [sum, east, north];
    }
  }
  const half = Math.min(80, reach * 0.45), center = Math.min(Math.max(x, half - reach), reach - half);
  return { level, line: { from: { x: center - half, y }, to: { x: center + half, y } } };
}

/** The mean of each cell with its neighbors, the cell itself counts most. */
function smooth(field: Float32Array, across: number) {
  let from = field, to = new Float32Array(field.length);
  for (const next of [1, across]) {
    for (let i = 0; i < field.length; i++) to[i] = ((from[i - next] ?? EMPTY) + 2 * from[i] + (from[i + next] ?? EMPTY)) / 4;
    [from, to] = [to, new Float32Array(field.length)];
  }
  return from;
}
