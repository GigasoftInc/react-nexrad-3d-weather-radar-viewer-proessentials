import { bunzip } from './bunzip';
import { createLayers } from './geometry';
import { readLevel2, type Volume } from './level2';
import type { Line } from './grids';
import { fillGrid, findView, type Grid } from './storm';
import { buildSurface } from './surface';

export type Request = { id: number } & (
  /** Reads a file of a person, or one from the net. With `first` only so many bytes, and the first turn of the antenna in them. */
  | { kind: 'open'; from: Blob | string; first?: number }
  /** The surface of the last file, in 3D. */
  | { kind: 'surface'; level: number }
);

export type Reply = { id: number } & (
  | { kind: 'progress'; share: number }
  /** With a level for the surface and a line for the cross section, unless only the first turn was asked for. */
  | { kind: 'volume'; volume: Volume; level?: number; line?: Line }
  | { kind: 'surface'; level: number; reach: number; floats: Float32Array<ArrayBuffer> }
  | { kind: 'failed'; message: string }
);

let grid: Grid | undefined;
let loading: AbortController | undefined;

const reply = (message: Reply, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { id } = data;
  try {
    if (data.kind === 'surface') {
      if (!grid) return;
      const floats = buildSurface(grid, data.level);
      reply({ id, kind: 'surface', level: data.level, reach: grid.reach, floats }, [floats.buffer]);
      return;
    }
    loading?.abort();
    loading = new AbortController();
    const { signal } = loading;
    const progress = (share: number) => reply({ id, kind: 'progress', share });
    let volume = readLevel2(await read(data.from, data.first, signal, progress), bunzip, data.first ? 1 : undefined);
    if (signal.aborted) return;
    if (data.first) {
      if (!volume.whole) volume = readLevel2(await read(data.from, data.first * 2, signal, progress), bunzip, 1);
      volume.sweeps[0].moments = { REF: volume.sweeps[0].moments.REF };
      reply({ id, kind: 'volume', volume });
      return;
    }
    const layers = createLayers(volume, 'REF');
    if (!layers.length) throw new Error('This file has no reflectivity.');
    grid = fillGrid(layers);
    reply({ id, kind: 'volume', volume, ...findView(grid) });
  } catch (error) {
    if ((error as Error).name === 'AbortError') return;
    reply({ id, kind: 'failed', message: error instanceof TypeError ? 'The storage of NOAA cannot be reached.' : (error as Error).message });
  }
};

async function read(from: Blob | string, first: number | undefined, signal: AbortSignal, onProgress: (share: number) => void) {
  let blob: Blob;
  if (typeof from === 'string') {
    const response = await fetch(from, { signal, headers: first ? { Range: `bytes=0-${first - 1}` } : undefined });
    if (!response.ok || !response.body) throw new Error(`This scan could not be loaded: HTTP ${response.status}.`);
    const size = Number(response.headers.get('content-length')) || 5e6;
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let loaded = 0;
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      parts.push(part.value);
      loaded += part.value.length;
      onProgress(Math.min(loaded / size, 1));
    }
    blob = new Blob(parts);
  } else blob = from;
  // Files until 2016 are packed as a whole, unless the server has unpacked them on the way.
  const [one, two] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const packed = one === 0x1f && two === 0x8b;
  return new Uint8Array(await new Response(packed ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob).arrayBuffer());
}
