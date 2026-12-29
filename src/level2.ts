/** What the radar measures. The names are those of the files. */
export type Product = 'REF' | 'VEL' | 'SW' | 'ZDR' | 'RHO' | 'PHI';

/** One product in one turn of the antenna: a row of gates for each direction. */
export interface Moment {
  gates: number;
  /** Meters from the radar to the middle of the first gate, and from gate to gate. */
  first: number;
  step: number;
  /** value = (number - offset) / scale. 0 is no echo, and 1 is an echo that cannot be placed. */
  scale: number;
  offset: number;
  data: Uint8Array | Uint16Array;
}

/** One turn of the antenna. */
export interface Sweep {
  /** Degrees above the horizon. */
  elevation: number;
  /** Milliseconds since 1970. */
  time: number;
  /** Degrees from north, clockwise, for each row, in the order of the scan. */
  azimuths: Float32Array;
  /** The highest speed that the radar can tell, in m/s. Faster wind appears with the wrong sign. */
  nyquist: number;
  moments: Partial<Record<Product, Moment>>;
}

export interface Volume {
  station: string;
  time: number;
  /** Degrees, and meters above the sea. Old files do not have them. */
  latitude?: number;
  longitude?: number;
  altitude?: number;
  /** The number of the scan pattern. */
  pattern: number;
  sweeps: Sweep[];
  /** False when the file has ended before the last turn that was asked for. */
  whole: boolean;
}

interface Ray {
  azimuth: number;
  elevation: number;
  time: number;
  nyquist: number;
  moments: { product: Product; first: number; step: number; scale: number; offset: number; wide: boolean; gates: number; from: number; bytes: Uint8Array }[];
}

const DAY = 86_400_000;
const PRODUCTS = new Set<string>(['REF', 'VEL', 'SW', 'ZDR', 'RHO', 'PHI']);

const text = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to)).replace(/[^\w.]/g, '');

/**
 * Reads a NEXRAD Level II file, new ones with message 31 and the older ones with message 1.
 * With `only` it stops after so many turns of the antenna.
 */
export function readLevel2(file: Uint8Array, unpack: (record: Uint8Array) => Uint8Array, only = Infinity): Volume {
  const head = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const kind = text(file, 0, 8);
  if (!/^(AR2V|ARCHIVE)/.test(kind)) throw new Error('This is not a NEXRAD Level II file.');
  const volume: Volume = { station: text(file, 20, 24), time: (head.getUint32(12) - 1) * DAY + head.getUint32(16), pattern: 0, sweeps: [], whole: true };

  let rays: Ray[] = [], cut = -1;
  const finish = () => {
    if (rays.length > 1) volume.sweeps.push(createSweep(rays));
    rays = [];
  };
  const add = (number: number, ray: Ray) => {
    if (number !== cut) finish();
    cut = number;
    rays.push(ray);
  };

  if (text(file, 28, 31) === 'BZh') {
    for (let at = 24; at + 4 < file.length && volume.sweeps.length < only;) {
      const length = Math.abs(head.getInt32(at));
      at += 4;
      // The last record of a file that was cut off is not complete.
      if (length === 0 || at + length > file.length) break;
      readMessages(unpack(file.subarray(at, at + length)), volume, add);
      at += length;
    }
  } else readMessages(file.subarray(24), volume, add, only);
  if (volume.sweeps.length < only) {
    volume.whole = only === Infinity;
    finish();
  }
  if (!volume.sweeps.length) throw new Error('This file has no radar data.');
  return volume;
}

/** The messages of one record. Radar data have the numbers 31 and 1, all others are about the radar itself. */
function readMessages(bytes: Uint8Array, volume: Volume, add: (cut: number, ray: Ray) => void, only = Infinity) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 28 < bytes.length && volume.sweeps.length < only;) {
    const type = bytes[at + 15];
    let length = view.getUint16(at + 12);
    if (length === 65_535) length = view.getUint32(at + 24) / 2;
    const from = at + 28;
    if (type === 31) {
      if (at + 12 + length * 2 > bytes.length) break;
      add(bytes[from + 22], readRay(bytes, view, from, volume));
      at += 12 + length * 2;
    } else {
      if (type === 1 && at + 2432 <= bytes.length) add(view.getUint16(from + 16), readOldRay(bytes, view, from, volume));
      at += 2432;
    }
  }
}

/** Message 31, since 2008. */
function readRay(bytes: Uint8Array, view: DataView, from: number, volume: Volume): Ray {
  const ray: Ray = {
    azimuth: view.getFloat32(from + 12), elevation: view.getFloat32(from + 24),
    time: (view.getUint16(from + 8) - 1) * DAY + view.getUint32(from + 4), nyquist: 0, moments: [],
  };
  for (let i = 0; i < view.getUint16(from + 30); i++) {
    const pointer = view.getUint32(from + 32 + i * 4);
    if (!pointer) continue;
    const at = from + pointer, name = text(bytes, at + 1, at + 4);
    if (name === 'VOL') {
      volume.latitude = view.getFloat32(at + 8);
      volume.longitude = view.getFloat32(at + 12);
      volume.altitude = view.getInt16(at + 16) + view.getUint16(at + 18);
      volume.pattern = view.getUint16(at + 40);
    } else if (name === 'RAD') ray.nyquist = view.getInt16(at + 16) / 100;
    else if (PRODUCTS.has(name)) {
      ray.moments.push({
        product: name as Product, gates: view.getUint16(at + 8), first: view.getUint16(at + 10), step: view.getUint16(at + 12),
        wide: bytes[at + 19] === 16, scale: view.getFloat32(at + 20), offset: view.getFloat32(at + 24), from: at + 28, bytes,
      });
    }
  }
  return ray;
}

/** Message 1, from 1991 to 2008, with one degree for each ray and gates of 1 km or 250 m. */
function readOldRay(bytes: Uint8Array, view: DataView, from: number, volume: Volume): Ray {
  const degrees = (at: number) => view.getUint16(from + at) * 180 / 32_768;
  volume.pattern = view.getUint16(from + 44);
  const surveillance = { first: view.getInt16(from + 18), step: view.getUint16(from + 22), gates: view.getUint16(from + 26) };
  const doppler = { first: view.getInt16(from + 20), step: view.getUint16(from + 24), gates: view.getUint16(from + 28) };
  const moments: Ray['moments'] = [];
  const add = (product: Product, pointer: number, shape: typeof doppler, scale: number, offset: number) => {
    const start = view.getUint16(from + pointer);
    if (start && shape.gates) moments.push({ product, ...shape, wide: false, scale, offset, from: from + start, bytes });
  };
  add('REF', 36, surveillance, 2, 66);
  add('VEL', 38, doppler, view.getUint16(from + 42) === 4 ? 1 : 2, 129);
  add('SW', 40, doppler, 2, 129);
  return {
    azimuth: degrees(8), elevation: degrees(14), time: (view.getUint16(from + 4) - 1) * DAY + view.getUint32(from), nyquist: view.getInt16(from + 60) / 100, moments,
  };
}

/** Puts the rays of one turn together, each product in one array. */
function createSweep(rays: Ray[]): Sweep {
  const middle = [...rays].sort((a, b) => a.elevation - b.elevation)[rays.length >> 1];
  const sweep: Sweep = {
    elevation: middle.elevation, time: rays[0].time, nyquist: middle.nyquist, azimuths: Float32Array.from(rays, ray => ray.azimuth), moments: {},
  };
  rays.forEach((ray, row) => ray.moments.forEach(({ product, gates, first, step, scale, offset, wide, from, bytes }) => {
    const moment = sweep.moments[product] ??= {
      gates: Math.max(...rays.map(other => other.moments.find(m => m.product === product)?.gates ?? 0)), first, step, scale, offset, data: new Uint8Array(0),
    };
    if (!moment.data.length) moment.data = new (wide ? Uint16Array : Uint8Array)(moment.gates * rays.length);
    const start = row * moment.gates;
    if (wide) for (let gate = 0; gate < gates; gate++) moment.data[start + gate] = bytes[from + gate * 2] << 8 | bytes[from + gate * 2 + 1];
    else moment.data.set(bytes.subarray(from, from + gates), start);
  }));
  return sweep;
}
