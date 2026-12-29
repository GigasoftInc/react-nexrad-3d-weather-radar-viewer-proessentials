import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createLayers, type Place } from './geometry';
import { findStrongest } from './grids';
import type { Product } from './level2';
import { useMap } from './map';
import { MapChart } from './MapChart';
import { gradient, PRODUCTS } from './products';
import { ProfileChart } from './ProfileChart';
import { SectionChart } from './SectionChart';
import { StationPicker } from './StationPicker';
import { STATIONS } from './stations';
import { HEIGHTS, StormChart } from './StormChart';
import { THEMES, ThemeProvider } from './theme';
import { useDrop } from './useDrop';
import { useLoop } from './useLoop';
import { usePrint } from './usePrint';
import { SCENE, useRadar, type Radar, type Surface } from './useRadar';
import { useWebGpu } from './useWebGpu';

/** Across the squall line of the first scan, it is longer than the usual line. */
const SCENE_LINE = { from: { x: -165, y: 20 }, to: { x: 95, y: -20 } };

export function App() {
  const hasWebGpu = useWebGpu();
  /** The level that a person has chosen, for this storm only. */
  const [chosen, setChosen] = useState<{ storm: string; level: number }>();
  const { radar, surface, progress, error, openScene, openFiles, openStation } = useRadar(useDeferredValue(chosen)?.level);
  const storm = radar && (radar.scan ? radar.station.id : radar.name);
  if (chosen && storm && chosen.storm !== storm) setChosen(undefined);
  const [light, setLight] = useState(false);
  const { dragging, handlers } = useDrop(openFiles);
  usePrint();

  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);

  // A station at the end of the address opens its latest scan: #KTLX
  useEffect(() => {
    const station = location.hash.slice(1).toUpperCase();
    if (STATIONS.some(({ id }) => id === station)) openStation(station);
    else openScene();
  }, [openScene, openStation]);
  const pick = (id: string) => {
    history.replaceState(null, '', `#${id}`);
    openStation(id);
  };

  return (
    <ThemeProvider value={light ? THEMES.Light : THEMES.Dark}>
      <main {...handlers} data-dragging={dragging}>
        <header>
          <h1>React 3D Weather Radar</h1>
          <p>
            <a href="https://gigasoft.com/react-chart-library">React chart library by Gigasoft</a>
            <a href="https://github.com/GigasoftInc/react-nexrad-3d-weather-radar-viewer-proessentials">Source on GitHub</a>
          </p>
          <div className="open">
            <StationPicker station={radar?.scan ? radar.station.id : ''} onPick={pick} />
            <label className="button">
              Open Level II file
              <input
                type="file"
                onChange={event => {
                  openFiles([...event.target.files ?? []]);
                  event.target.value = '';
                }}
              />
            </label>
            {progress !== undefined && <progress value={progress || undefined} aria-label="Loading the radar" />}
          </div>
          <button aria-pressed={light} onClick={() => setLight(!light)}>Light theme</button>
        </header>
        {error && <p role="alert">{error}</p>}
        {hasWebGpu === false
          ? <p className="notice" role="alert">This radar draws with WebGPU, and this browser does not offer it. A current Chrome or Edge does.</p>
          : radar && hasWebGpu
            ? <Viewer key={storm} radar={radar} surface={surface} level={chosen?.level ?? radar.level} onLevel={level => setChosen({ storm: storm!, level })} onStation={pick} />
            : <p className="notice" role="status">Loading the radar</p>}
      </main>
    </ThemeProvider>
  );
}

/** Four charts of one scan. They share the product, the line and the place under the mouse. */
function Viewer({ radar, surface: latest, level, onLevel, onStation }: { radar: Radar; surface?: Surface; level: number; onLevel: (level: number) => void; onStation: (id: string) => void }) {
  const { volume, station, scan } = radar;
  const map = useMap(station);
  const [wanted, setWanted] = useState<Product>('REF');
  const [angle, setAngle] = useState(0);
  const [stretch, setStretch] = useState(4);
  const [open, setOpen] = useState(true);
  const [line, setLine] = useState(radar.name === SCENE ? SCENE_LINE : radar.line);
  const [mark, setMark] = useState<Place>();
  const loop = useLoop(station.id, scan);
  const [charts, setCharts] = useState(0);
  const ready = () => setCharts(count => count + 1);

  const products = useMemo(() => (Object.keys(PRODUCTS) as Product[]).filter(product => volume.sweeps.some(({ moments }) => moments[product])), [volume]);
  const product = products.includes(wanted) ? wanted : products[0];
  const look = PRODUCTS[product];
  const layers = useMemo(() => createLayers(volume, product), [volume, product]);
  const rain = useMemo(() => createLayers(volume, 'REF'), [volume]);
  const strongest = useMemo(() => findStrongest(rain, line), [rain, line]);
  const layer = layers[Math.min(angle, layers.length - 1)];
  // The 3D view needs a moment for a new line, the other charts do not wait for it. The last surface stays until the next one is there.
  const [surface, setSurface] = useState(latest);
  if (latest && latest !== surface) setSurface(latest);
  const shownLine = useDeferredValue(line), shownStretch = useDeferredValue(stretch);
  // The loop has the lowest beam of each scan, with the reflectivity.
  const frame = loop.at === undefined ? undefined : loop.frames[loop.at];
  const onMap = frame ? { layer: frame.layer, look: PRODUCTS.REF } : { layer, look };

  return (
    <>
      <div className="controls">
        <div role="group" aria-label="Product">
          {products.map(name => <button key={name} aria-pressed={product === name} title={PRODUCTS[name].about} onClick={() => setWanted(name)}>{PRODUCTS[name].short}</button>)}
        </div>
        <label>
          <span>Beam {layer.elevation.toFixed(1)}&deg;</span>
          <input type="range" min="0" max={layers.length - 1} step="1" value={Math.min(angle, layers.length - 1)} onChange={event => setAngle(event.target.valueAsNumber)} />
        </label>
        <label>
          <span>3D from {level} dBZ</span>
          <input type="range" min="10" max="65" step="5" value={level} onChange={event => onLevel(event.target.valueAsNumber)} />
        </label>
        <label>
          <span>Heights x {stretch}</span>
          <input type="range" min="1" max="10" step="0.5" value={stretch} onChange={event => setStretch(event.target.valueAsNumber)} />
        </label>
        <label>
          <input type="checkbox" checked={open} onChange={event => setOpen(event.target.checked)} />
          <span>Cut open at the line</span>
        </label>
        {scan && !frame && <button onClick={loop.open} disabled={loop.loading !== undefined}>{loop.loading ? `Loading ${loop.loading}` : 'Loop of the last scans'}</button>}
        {frame && (
          <div role="group" aria-label="Loop">
            <button onClick={() => loop.setPlaying(!loop.playing)}>{loop.playing ? 'Pause' : 'Play'}</button>
            <label>
              <input
                type="range" min="0" max={loop.frames.length - 1} step="1" value={loop.at}
                onChange={event => {
                  loop.setPlaying(false);
                  loop.setAt(event.target.valueAsNumber);
                }}
              />
              <span>{clock(frame.time)} UTC</span>
            </label>
            <button onClick={loop.close}>End</button>
          </div>
        )}
      </div>
      <div className="viewer" data-charts={charts}>
        <figure className="storm">
          <figcaption>3D, reflectivity from {surface?.level ?? level} dBZ</figcaption>
          {surface && <StormChart surface={surface} rain={rain} layers={layers} look={look} line={shownLine} open={open} stretch={shownStretch} map={map} />}
          <Scale colors={HEIGHTS} ticks={[0, 3, 6, 9, 12, 15, 18]} unit="km high" />
        </figure>
        <figure className="above">
          <figcaption>{onMap.look.name}, beam {onMap.layer.elevation.toFixed(1)}&deg;{frame && `, ${clock(frame.time)} UTC`}</figcaption>
          <MapChart layer={onMap.layer} look={onMap.look} station={station} map={map} line={line} onLine={setLine} mark={mark} onMark={setMark} onStation={onStation} onCreate={ready} />
          <Scale colors={onMap.look.colors} unit={onMap.look.unit} />
        </figure>
        <figure className="section">
          <figcaption>Cross section from A to B</figcaption>
          <SectionChart layers={layers} look={look} line={line} mark={mark} onMark={setMark} onCreate={ready} />
        </figure>
        <figure className="values">
          <figcaption>{mark ? 'Above the mouse' : 'Above the strongest place of the line'}</figcaption>
          <ProfileChart layers={layers} look={look} place={mark ?? strongest} onCreate={ready} />
        </figure>
      </div>
      <footer>
        {station.id} {station.name}, {new Date(volume.time).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC
        {scan && `, ${ago(volume.time)}`}{', '}scan pattern {volume.pattern}, {layers.length} beams.
        {' '}Data: NOAA. Not for decisions about safety, warnings are at <a href="https://www.weather.gov/">weather.gov</a>.
      </footer>
    </>
  );
}

const clock = (time: number) => new Date(time).toISOString().slice(11, 16);

function ago(time: number) {
  const minutes = Math.round((Date.now() - time) / 60_000);
  return minutes < 90 ? `${minutes} minutes ago` : `${Math.round(minutes / 60)} hours ago`;
}

function Scale({ colors, unit, ticks = colors.map(([value]) => value) }: { colors: [number, string][]; unit: string; ticks?: number[] }) {
  const from = colors[0][0], length = colors[colors.length - 1][0] - from;
  const shown = ticks.length > 11 ? ticks.filter(tick => tick % 10 === 0) : ticks;
  return (
    <div className="scale" style={{ background: gradient(colors) }}>
      {shown.map(tick => <span key={tick} style={{ bottom: `${(tick - from) / length * 100}%` }}>{tick}</span>)}
      <b>{unit}</b>
    </div>
  );
}
