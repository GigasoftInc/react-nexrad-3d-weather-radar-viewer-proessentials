import { beamHeight, columnAt, direction, NOTHING, type Layer, type Place } from './geometry';

/** A line on the map, from A to B. */
export interface Line {
  from: Place;
  to: Place;
}

export const lengthOf = ({ from, to }: Line) => Math.hypot(to.x - from.x, to.y - from.y);

/** Km above the radar that the section shows. */
export const TOP = 18;

/** Evenly spaced values, the first row is the lowest one. */
export interface Flat {
  columns: number;
  rows: number;
  values: Float32Array;
}

/** The part of the map between two places, for one turn of the antenna. */
export function createMap(layer: Layer, [west, east]: [number, number], [south, north]: [number, number], columns: number, rows: number): Flat {
  const values = new Float32Array(columns * rows);
  for (let row = 0, i = 0; row < rows; row++) {
    const y = south + row / (rows - 1) * (north - south);
    for (let column = 0; column < columns; column++, i++) {
      const x = west + column / (columns - 1) * (east - west);
      values[i] = layer.at(Math.hypot(x, y), direction(x, y));
    }
  }
  return { columns, rows, values };
}

/** The place on a line with the most rain above it, strong and high. */
export function findStrongest(rain: Layer[], { from, to }: Line) {
  let best = 0, place = from;
  for (let k = 0; k <= 80; k++) {
    const x = from.x + (to.x - from.x) * k / 80, y = from.y + (to.y - from.y) * k / 80;
    const sum = columnAt(rain, x, y).reduce((all, { value, height }, i, beams) => all + Math.max(value, 0) * (height - (beams[i - 1]?.height ?? 0)), 0);
    if (sum > best) [best, place] = [sum, { x, y }];
  }
  return place;
}

/** The air above a line. Between two turns of the antenna the values are mixed, or the nearest one is taken. */
export function createSection(layers: Layer[], { from, to }: Line, columns: number, rows: number, mixed: boolean): Flat {
  const values = new Float32Array(columns * rows).fill(NOTHING);
  const highest = layers[layers.length - 1].elevation + 0.5;
  for (let column = 0; column < columns; column++) {
    const share = column / (columns - 1), x = from.x + (to.x - from.x) * share, y = from.y + (to.y - from.y) * share;
    const beams = columnAt(layers, x, y), last = beamHeight(Math.hypot(x, y), highest);
    for (let row = 0, k = 0; row < rows; row++) {
      const height = row / (rows - 1) * TOP;
      if (height > last) break;
      while (k < beams.length - 1 && beams[k + 1].height < height) k++;
      const below = beams[k], above = beams[k + 1];
      let value = below.value;
      if (above && height > below.height) {
        const part = (height - below.height) / (above.height - below.height);
        if (mixed && value !== NOTHING && above.value !== NOTHING) value += (above.value - value) * part;
        else if (part > 0.5) value = above.value;
      }
      values[row * columns + column] = value;
    }
  }
  return { columns, rows, values };
}
