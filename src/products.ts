import { PERGB } from 'proessentials-react';
import type { Product } from './level2';

/** How a product is shown: the colors belong to values, and between them they are mixed. */
export interface Look {
  name: string;
  /** For the button. */
  short: string;
  about: string;
  unit: string;
  digits: number;
  colors: [value: number, color: string][];
}

export const PRODUCTS: Record<Product, Look> = {
  REF: {
    name: 'Reflectivity', short: 'Reflectivity', about: 'How much comes back: rain, hail and snow', unit: 'dBZ', digits: 0,
    // The colors of the National Weather Service.
    colors: [
      [-10, '#08080c'], [-5, '#3c3c48'], [0, '#64646e'], [5, '#00ecec'], [10, '#01a0f6'], [15, '#003cf6'], [20, '#00ff00'], [25, '#00c800'], [30, '#008b00'],
      [35, '#ffff00'], [40, '#e7c000'], [45, '#ff9000'], [50, '#ff0000'], [55, '#be0000'], [60, '#ff00ff'], [65, '#9955c9'], [70, '#c8c8ff'], [76, '#ffffff'],
    ],
  },
  VEL: {
    name: 'Velocity', short: 'Velocity', about: 'Wind along the beam: green comes to the radar, red goes away', unit: 'm/s', digits: 1,
    colors: [[-40, '#d8fff4'], [-26, '#00e08a'], [-12, '#008c46'], [-2, '#24402c'], [0, '#38383c'], [2, '#402424'], [12, '#9c1414'], [26, '#ff3c3c'], [40, '#ffe0b4']],
  },
  SW: {
    name: 'Spectrum width', short: 'Width', about: 'How different the speeds are: turbulence', unit: 'm/s', digits: 1,
    colors: [[0, '#202028'], [3, '#30608c'], [6, '#3cb478'], [9, '#f0e050'], [12, '#f08030'], [16, '#f03030']],
  },
  ZDR: {
    name: 'Differential reflectivity', short: 'ZDR', about: 'Flat drops give more in the horizontal: large rain drops', unit: 'dB', digits: 1,
    colors: [[-4, '#202020'], [-1, '#606070'], [0, '#a0a0b0'], [0.5, '#3050d0'], [1, '#30a0f0'], [2, '#40d080'], [3, '#f0e040'], [4, '#f09030'], [6, '#e03030'], [8, '#f0a0f0']],
  },
  RHO: {
    name: 'Correlation', short: 'Correlation', about: 'How equal the echoes are: low in hail, in melting snow and in debris', unit: '', digits: 2,
    colors: [[0.2, '#202060'], [0.6, '#3040c0'], [0.8, '#40b0e0'], [0.9, '#60d060'], [0.95, '#f0e040'], [0.97, '#f0a030'], [1, '#b02030'], [1.05, '#f0c0d0']],
  },
  PHI: {
    name: 'Differential phase', short: 'Phase', about: 'How much rain the beam has crossed', unit: 'deg', digits: 0,
    colors: [[0, '#3030a0'], [60, '#30a0f0'], [120, '#40d080'], [180, '#f0e040'], [240, '#f08030'], [300, '#d03060'], [360, '#8030a0']],
  },
};

const channels = (color: string) => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));

/** The colors of a scale from its first to its last value, in even steps. */
export function createBands(colors: [number, string][], count: number, shade = 1) {
  const from = colors[0][0], to = colors[colors.length - 1][0];
  return Array.from({ length: count }, (_, i) => {
    const value = from + (i + 0.5) * (to - from) / count;
    const next = Math.max(colors.findIndex(([end]) => end >= value), 1);
    const [low, high] = [colors[next - 1], colors[next]], share = (value - low[0]) / (high[0] - low[0]);
    const [a, b] = [channels(low[1]), channels(high[1])];
    const [red, green, blue] = a.map((start, k) => Math.round((start + (b[k] - start) * share) * shade));
    return PERGB(255, red, green, blue);
  });
}

/** Gives the color of a value. */
export function createColors(colors: [number, string][], shade = 1) {
  const bands = createBands(colors, 256, shade), from = colors[0][0], perUnit = 256 / (colors[colors.length - 1][0] - from);
  return (value: number) => bands[Math.min(Math.max(Math.floor((value - from) * perUnit), 0), 255)];
}

export const gradient = (colors: [number, string][]) => {
  const from = colors[0][0], length = colors[colors.length - 1][0] - from;
  return `linear-gradient(to top, ${colors.map(([value, color]) => `${color} ${((value - from) / length * 100).toFixed(1)}%`).join(', ')})`;
};

export const describe = (value: number, { unit, digits }: Look) => `${value.toFixed(digits)} ${unit}`.trim();

/** A color of the page as a color of the chart. */
export function chartColor(color: string) {
  const [red, green, blue] = channels(color);
  return PERGB(255, red, green, blue);
}
