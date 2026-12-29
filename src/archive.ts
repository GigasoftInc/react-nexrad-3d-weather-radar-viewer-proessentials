import { STATIONS } from './stations';

/** The open data of NOAA, kept by Unidata at Amazon. Every page may read them. */
const STORAGE = 'https://unidata-nexrad-level2.s3.amazonaws.com/';
const MINUTE = 60_000;

export interface Scan {
  key: string;
  url: string;
  /** Milliseconds since 1970. */
  time: number;
  /** In bytes. */
  size: number;
}

/** KFWS20250304_110319_V06 has the station and the time in its name. */
export function readName(name: string) {
  const parts = /([A-Z][A-Z0-9]{3})(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)/.exec(name);
  if (!parts) return undefined;
  const [year, month, day, hour, minute, second] = parts.slice(2).map(Number);
  return { station: parts[1], time: Date.UTC(year, month - 1, day, hour, minute, second) };
}

const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);

/** The scans of a station since a time, the oldest first. */
export async function listScans(station: string, since: number, signal?: AbortSignal): Promise<Scan[]> {
  const scans: Scan[] = [];
  const today = new Date().toISOString().slice(0, 10);
  // Each day in UTC has a folder of its own.
  for (let time = since; ; time += 1440 * MINUTE) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (day > today) return scans;
    const folder = `${day.replaceAll('-', '/')}/${station}/`;
    const query = new URLSearchParams({ 'list-type': '2', prefix: folder, 'start-after': `${folder}${station}${stamp(since)}` });
    const response = await fetch(`${STORAGE}?${query}`, { signal });
    if (!response.ok) throw new Error(`The storage of NOAA answers with HTTP ${response.status}.`);
    const list = new DOMParser().parseFromString(await response.text(), 'text/xml');
    for (const entry of list.querySelectorAll('Contents')) {
      const key = entry.querySelector('Key')!.textContent!, about = readName(key);
      if (about && !key.endsWith('_MDM')) scans.push({ key, url: STORAGE + key, time: about.time, size: Number(entry.querySelector('Size')!.textContent) });
    }
  }
}

/** The last scan of a station. */
export async function findLatest(station: string, signal?: AbortSignal) {
  const latest = (await listScans(station, Date.now() - 45 * MINUTE, signal)).at(-1) ?? (await listScans(station, Date.now() - 1440 * MINUTE, signal)).at(-1);
  if (!latest) throw new Error(`${station} has sent nothing in the last 24 hours.`);
  return latest;
}

/** The stations with the largest scans at this moment. Rain makes a scan large, a clear sky packs to nearly nothing. */
export async function findWeather(signal?: AbortSignal) {
  const waiting = STATIONS.filter(({ airport }) => !airport), found: { station: string; size: number }[] = [];
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const last = (await listScans(next.id, Date.now() - 20 * MINUTE, signal).catch(() => [])).at(-1);
      if (last) found.push({ station: next.id, size: last.size });
    }
  }));
  signal?.throwIfAborted();
  return found.sort((a, b) => b.size - a.size);
}
