import { useEffect, useState } from 'react';
import { toPlace } from './geometry';
import type { Station } from './stations';

/** State and county lines of the US Census, and cities of Natural Earth, seen from a radar. All lengths are in km. */
export interface Map {
  station: Station;
  lines: Outline[];
  cities: { name: string; x: number; y: number }[];
}

export interface Outline {
  /** A state line or a coast, otherwise the line of a county. */
  state: boolean;
  /** x and y in turns. */
  points: Float32Array;
  west: number;
  east: number;
  south: number;
  north: number;
}

/** Farther away than any radar looks. */
const FARTHEST = 520;
const KM_PER_DEGREE = 111.2;

let files: ReturnType<typeof load> | undefined;

async function load() {
  const [borders, cities] = await Promise.all(['borders.bin.gz', 'cities.csv'].map(async name => {
    const response = await fetch(`./data/${name}`);
    if (!response.ok) throw new Error(`The map could not be loaded: HTTP ${response.status}`);
    return response.blob();
  }));
  const [one, two] = new Uint8Array(await borders.slice(0, 2).arrayBuffer());
  const packed = one === 0x1f && two === 0x8b;
  const bytes = await new Response(packed ? borders.stream().pipeThrough(new DecompressionStream('gzip')) : borders).arrayBuffer();
  // Latitude, longitude, name, the largest city first.
  const rows = (await cities.text()).trim().split('\n').map(line => /^([-\d.]+),([-\d.]+),(.+)$/.exec(line)!);
  return { bytes, cities: rows.map(([, latitude, longitude, name]) => ({ name, latitude: Number(latitude), longitude: Number(longitude) })) };
}

/** The map around a radar, undefined until it is loaded. */
export function useMap(station: Station) {
  const [map, setMap] = useState<Map>();
  useEffect(() => {
    let wanted = true;
    // Without the map the radar still works.
    (files ??= load()).then(data => { if (wanted) setMap(createMap(data, station)); }, () => { files = undefined; });
    return () => { wanted = false; };
  }, [station]);
  return map?.station === station ? map : undefined;
}

function createMap({ bytes, cities }: Awaited<ReturnType<typeof load>>, station: Station): Map {
  const [count, total] = new Uint32Array(bytes, 0, 2);
  // For each line its first place in thousandths of a degree, its kind and its length, then the steps from place to place.
  const first = new Int32Array(bytes, 8, count * 2), head = new Uint16Array(bytes, 8 + count * 8, count * 2);
  const steps = new Int16Array(bytes, 8 + count * 12, total * 2);
  const lines: Outline[] = [], nearby = FARTHEST / KM_PER_DEGREE / Math.cos(station.latitude * Math.PI / 180);
  for (let i = 0, at = 0; i < count; i++) {
    const length = head[i * 2 + 1];
    let longitude = first[i * 2], latitude = first[i * 2 + 1];
    if (Math.abs(longitude / 1000 - station.longitude) < nearby * 1.2 && Math.abs(latitude / 1000 - station.latitude) < FARTHEST / KM_PER_DEGREE * 1.2) {
      const points = new Float32Array(length * 2);
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (let k = 0; k < length; k++) {
        longitude += steps[at + k];
        latitude += steps[total + at + k];
        const { x, y } = toPlace(latitude / 1000, longitude / 1000, station);
        points[k * 2] = x;
        points[k * 2 + 1] = y;
        west = Math.min(west, x);
        east = Math.max(east, x);
        south = Math.min(south, y);
        north = Math.max(north, y);
      }
      lines.push({ state: head[i * 2] === 1, points, west, east, south, north });
    }
    at += length;
  }
  const places = cities.map(({ name, latitude, longitude }) => ({ name, ...toPlace(latitude, longitude, station) }));
  return { station, lines, cities: places.filter(({ x, y }) => Math.hypot(x, y) < FARTHEST) };
}
