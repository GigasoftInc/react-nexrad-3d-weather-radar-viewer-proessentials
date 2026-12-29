import { useCallback, useEffect, useRef, useState } from 'react';
import { findLatest, listScans, readName, type Scan } from './archive';
import type { Line } from './grids';
import type { Volume } from './level2';
import type { Reply, Request } from './radar.worker';
import { STATIONS, type Station } from './stations';

/** The storm that the app begins with, 2025-03-04 11:03 UTC, near Dallas. */
export const SCENE = 'KFWS20250304_110319_V06.gz';

export interface Radar {
  volume: Volume;
  name: string;
  station: Station;
  /** The scan in the storage, when it is live. */
  scan?: Scan;
  /** For the first look: dBZ of the surface, and the cross section. */
  level: number;
  line: Line;
}

export interface Surface {
  /** The scan that it belongs to. */
  volume: Volume;
  level: number;
  reach: number;
  floats: Float32Array<ArrayBuffer>;
}

/** Reads scans in a worker, and gives the surface of the storm for a level in dBZ. Without a level it takes one that fits the storm. */
export function useRadar(chosen: number | undefined) {
  const [radar, setRadar] = useState<Radar>();
  const [surface, setSurface] = useState<Surface>();
  /** From 0 to 1 while something is loaded. */
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const worker = useRef<Worker>(undefined);
  const asked = useRef<{ id: number; name: string; scan?: Scan }>({ id: 0, name: '' });
  const finding = useRef<AbortController>(undefined);
  const shown = useRef<Radar>(undefined);

  const open = useCallback((from: Blob | string, name: string, scan?: Scan) => {
    asked.current = { id: asked.current.id + 1, name, scan };
    setError(undefined);
    setProgress(0);
    worker.current!.postMessage({ kind: 'open', id: asked.current.id, from } satisfies Request);
  }, []);

  useEffect(() => {
    const created = worker.current = new Worker(new URL('./radar.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = ({ data }: MessageEvent<Reply>) => {
      const { id, name, scan } = asked.current;
      if (data.kind === 'surface') {
        // The surface of a scan that is no longer shown is of no use.
        if (shown.current && data.id === id) setSurface({ volume: shown.current.volume, level: data.level, reach: data.reach, floats: data.floats });
        return;
      }
      if (data.id !== id) return;
      if (data.kind === 'progress') {
        setProgress(data.share);
        return;
      }
      setProgress(undefined);
      if (data.kind === 'failed') {
        setError(data.message);
        return;
      }
      const { volume, level, line } = data, code = volume.station || readName(name)?.station || '';
      const known = STATIONS.find(station => station.id === code);
      const { latitude = known?.latitude, longitude = known?.longitude } = volume;
      if (latitude === undefined || longitude === undefined) {
        setError(`The place of the radar ${code} is not known.`);
        return;
      }
      shown.current = { volume, name, scan, level: level!, line: line!, station: { name: code, airport: false, ...known, id: code, latitude, longitude } };
      setRadar(shown.current);
    };
    return () => {
      finding.current?.abort();
      created.terminate();
    };
  }, []);

  const level = chosen ?? radar?.level;
  useEffect(() => {
    if (radar && level !== undefined) worker.current!.postMessage({ kind: 'surface', id: asked.current.id, level } satisfies Request);
  }, [radar, level]);

  const openScene = useCallback(() => {
    finding.current?.abort();
    open(new URL(`./data/${SCENE}`, document.baseURI).href, SCENE);
  }, [open]);

  const openFiles = useCallback((files: File[]) => {
    finding.current?.abort();
    if (files.length) open(files[0], files[0].name);
  }, [open]);

  const openStation = useCallback((station: string) => {
    finding.current?.abort();
    const { signal } = finding.current = new AbortController();
    setError(undefined);
    setProgress(0);
    findLatest(station, signal).then(
      scan => { if (!signal.aborted) open(scan.url, scan.key.split('/').at(-1)!, scan); },
      (reason: Error) => {
        if (signal.aborted) return;
        setProgress(undefined);
        setError(reason instanceof TypeError ? 'The storage of NOAA cannot be reached.' : reason.message);
      },
    );
  }, [open]);

  // A radar needs four to ten minutes for a scan. The next one comes by itself.
  const scan = radar?.scan, station = radar?.station.id;
  useEffect(() => {
    if (!scan || !station) return;
    const looking = new AbortController();
    const timer = setInterval(() => {
      if (document.hidden) return;
      listScans(station, scan.time + 1000, looking.signal).then(
        newer => {
          const next = newer.at(-1);
          // On a slow line it can still be on its way.
          if (next && next.key !== asked.current.scan?.key && !looking.signal.aborted) open(next.url, next.key.split('/').at(-1)!, next);
        },
        () => { /* It tries again a minute later. */ },
      );
    }, 60_000);
    return () => {
      looking.abort();
      clearInterval(timer);
    };
  }, [scan, station, open]);

  return { radar, surface: surface?.volume === radar?.volume ? surface : undefined, progress, error, openScene, openFiles, openStation };
}
