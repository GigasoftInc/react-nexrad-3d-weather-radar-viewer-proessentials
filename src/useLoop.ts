import { useCallback, useEffect, useRef, useState } from 'react';
import { listScans, type Scan } from './archive';
import { Layer } from './geometry';
import type { Reply, Request } from './radar.worker';

/** The scans of the loop, and how long each one stays, in milliseconds. */
const COUNT = 12, STAY = 220, STAY_LAST = 1200;
const WORKERS = 3;
/** The lowest turn of the antenna is at the beginning of a file, in the first quarter and in less than 2.4 MB. */
const firstBytes = (size: number) => Math.min(2_400_000, Math.ceil(size * 0.35));

export interface Frame {
  time: number;
  layer: Layer;
}

/** The lowest reflectivity of the last scans of a station. Only the first part of each file is loaded. */
export function useLoop(station: string, scan: Scan | undefined) {
  const [frames, setFrames] = useState<Frame[]>([]);
  /** For example "5 of 12", undefined when nothing is loaded. */
  const [loading, setLoading] = useState<string>();
  /** The frame on the map, undefined while the loop is off. */
  const [at, setAt] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const stop = useRef<() => void>(undefined);

  const close = useCallback(() => {
    stop.current?.();
    setLoading(undefined);
    setPlaying(false);
    setAt(undefined);
    setFrames([]);
  }, []);

  // A newer scan or another station is another loop.
  useEffect(() => close, [scan, close]);

  const open = useCallback(async () => {
    if (!scan) return;
    stop.current?.();
    const looking = new AbortController(), { signal } = looking, workers: Worker[] = [];
    stop.current = () => {
      looking.abort();
      workers.forEach(worker => worker.terminate());
    };
    setLoading('the list');
    const scans = (await listScans(station, scan.time - 180 * 60_000, signal).catch(() => [])).filter(({ time }) => time <= scan.time).slice(-COUNT);
    if (signal.aborted) return;
    const found: Frame[] = [];
    let next = 0, done = 0;
    const ask = (worker: Worker) => {
      if (next < scans.length) worker.postMessage({ kind: 'open', id: next, from: scans[next].url, first: firstBytes(scans[next].size) } satisfies Request);
      next++;
    };
    const finish = () => {
      stop.current?.();
      setLoading(undefined);
      if (found.length < 2) return;
      setFrames(found.sort((a, b) => a.time - b.time));
      setAt(0);
      setPlaying(true);
    };
    if (!scans.length) finish();
    for (let i = 0; i < Math.min(WORKERS, scans.length); i++) {
      const worker = new Worker(new URL('./radar.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (signal.aborted || data.kind === 'progress') return;
        // A scan that cannot be read is left out.
        if (data.kind === 'volume' && data.volume.sweeps[0].moments.REF) found.push({ time: data.volume.time, layer: new Layer(data.volume.sweeps[0], 'REF') });
        setLoading(`${++done} of ${scans.length}`);
        if (done === scans.length) finish();
        else ask(worker);
      };
      workers.push(worker);
      ask(worker);
    }
  }, [station, scan]);

  const count = frames.length;
  useEffect(() => {
    if (!playing || at === undefined) return;
    const timer = setTimeout(() => setAt((at + 1) % count), at === count - 1 ? STAY_LAST : STAY);
    return () => clearTimeout(timer);
  }, [playing, at, count]);

  return { frames, loading, at, playing, open, close, setPlaying, setAt };
}
