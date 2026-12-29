import type { Moment, Product, Sweep, Volume } from './level2';

/** All lengths are in km. x goes east from the radar, y goes north. */
export interface Place {
  x: number;
  y: number;
}

/** What a place without an echo has. */
export const NOTHING = -9999;

const EARTH = 6371;
/** Air bends the beam, as if the earth were a third larger. */
const BENT_EARTH = EARTH * 4 / 3;
const RADIANS = Math.PI / 180;

/** Height of the beam above the radar, at a distance along the ground. */
export function beamHeight(distance: number, elevation: number) {
  const turn = distance / BENT_EARTH;
  return BENT_EARTH * (Math.cos(elevation * RADIANS) / Math.cos(elevation * RADIANS + turn) - 1);
}

/** Length of the beam, at a distance along the ground. */
export function beamLength(distance: number, elevation: number) {
  const turn = distance / BENT_EARTH;
  return BENT_EARTH * Math.sin(turn) / Math.cos(elevation * RADIANS + turn);
}

/** Where a place on the earth is, seen from the radar. */
export function toPlace(latitude: number, longitude: number, radar: { latitude: number; longitude: number }): Place {
  const from = radar.latitude * RADIANS, to = latitude * RADIANS, turn = (longitude - radar.longitude) * RADIANS;
  const north = Math.cos(from) * Math.sin(to) - Math.sin(from) * Math.cos(to) * Math.cos(turn), east = Math.sin(turn) * Math.cos(to);
  const angle = Math.atan2(Math.hypot(north, east), Math.sin(from) * Math.sin(to) + Math.cos(from) * Math.cos(to) * Math.cos(turn));
  const length = Math.hypot(north, east) || 1;
  return { x: EARTH * angle * east / length, y: EARTH * angle * north / length };
}

/** One product in one turn of the antenna, ready to be asked for places. */
export class Layer {
  readonly elevation: number;
  /** The end of the last gate, along the ground. */
  readonly reach: number;
  private readonly moment: Moment;
  /** The ray for each twentieth of a degree, -1 where the scan has a gap. */
  private readonly rays = new Int16Array(7200).fill(-1);
  private readonly first: number;
  private readonly perGate: number;

  constructor(readonly sweep: Sweep, product: Product) {
    this.elevation = sweep.elevation;
    this.moment = sweep.moments[product]!;
    this.perGate = 1000 / this.moment.step;
    this.first = this.moment.first / 1000 - this.moment.step / 2000;
    this.reach = this.first + this.moment.gates * this.moment.step / 1000;
    const { azimuths } = sweep, half = Math.ceil(7200 / azimuths.length * 0.75);
    // From the outside to the middle, so that each place gets the nearest ray.
    for (let away = half; away >= 0; away--) {
      azimuths.forEach((azimuth, ray) => {
        const middle = Math.round(azimuth * 20);
        this.rays[(middle + away) % 7200] = this.rays[(middle - away + 7200) % 7200] = ray;
      });
    }
  }

  /** The value at a distance along the ground, in a direction in degrees. */
  at(distance: number, azimuth: number) {
    const ray = this.rays[Math.floor(azimuth * 20) % 7200];
    if (ray < 0) return NOTHING;
    const { gates, data, offset, scale } = this.moment;
    const gate = Math.floor((beamLength(distance, this.elevation) - this.first) * this.perGate);
    if (gate < 0 || gate >= gates) return NOTHING;
    const stored = data[ray * gates + gate];
    return stored < 2 ? NOTHING : (stored - offset) / scale;
  }
}

export const direction = (x: number, y: number) => (Math.atan2(x, y) / RADIANS + 360) % 360;

/** The turns of the antenna that have a product, from the lowest to the highest, each height once. */
export function createLayers({ sweeps }: Volume, product: Product) {
  const layers: Layer[] = [];
  for (const sweep of sweeps) {
    if (!sweep.moments[product] || layers.some(({ elevation }) => Math.abs(elevation - sweep.elevation) < 0.2)) continue;
    layers.push(new Layer(sweep, product));
  }
  return layers.sort((a, b) => a.elevation - b.elevation);
}

/** The values over one place on the ground, one for each layer. */
export function columnAt(layers: Layer[], x: number, y: number) {
  const distance = Math.hypot(x, y), azimuth = direction(x, y);
  return layers.map(layer => ({ height: beamHeight(distance, layer.elevation), value: layer.at(distance, azimuth) }));
}
