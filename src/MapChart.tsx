import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Pesgo, type PesgoChart, type PesgoEnums } from 'proessentials-react';
import { prepareContour, setLook, setValues } from './contour';
import { direction, NOTHING, toPlace, type Layer, type Place } from './geometry';
import { createMap, lengthOf, type Line } from './grids';
import type { Map } from './map';
import { setColors } from './prepare';
import { chartColor, describe, type Look } from './products';
import { STATIONS, type Station } from './stations';
import { useTheme, type Theme } from './theme';
import { useArea } from './useArea';

/** Values on the screen. */
const COLUMNS = 640, ROWS = 480;
/** Km across the shorter side: the closest look, the first one, and everything. */
const [CLOSEST, FIRST, WIDEST] = [15, 380, 1000];

/** The part of the map on the screen: its middle, and how many km fit across the shorter side. */
interface View extends Place {
  across: number;
}

interface Props {
  layer: Layer;
  look: Look;
  station: Station;
  map?: Map;
  line: Line;
  onLine: (line: Line) => void;
  /** The place under the mouse, here or in the cross section. */
  mark?: Place;
  onMark: (place?: Place) => void;
  onStation: (id: string) => void;
  onCreate: () => void;
}

/** One turn of the antenna from above. The wheel or two fingers zoom, a drag moves the map, or the line from A to B. */
export function MapChart({ layer, look, station, map, line, onLine, mark, onMark, onStation, onCreate }: Props) {
  const theme = useTheme();
  const chart = useRef<PesgoChart>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, across: Math.min(FIRST, layer.reach * 2.1) });
  const { host, area, measure } = useArea(chart, Pesgo1 => draw(Pesgo1, enums.current!));
  const enums = useRef<PesgoEnums>(undefined);
  const drag = useRef<{ part: 'from' | 'to' | 'line' | 'map'; x: number; y: number; line: Line; view: View }>(undefined);
  const fingers = useRef(new globalThis.Map<number, { x: number; y: number }>());

  const neighbors = useMemo(() => STATIONS.filter(({ id, airport }) => id !== station.id && !airport)
    .map(({ id, latitude, longitude }) => ({ id, ...toPlace(latitude, longitude, station) })).filter(({ x, y }) => Math.hypot(x, y) < WIDEST), [station]);

  function draw(Pesgo1: PesgoChart, E: PesgoEnums, again = false) {
    const { left, right, top, bottom } = Pesgo1.PeFunction.GetRectGraph();
    const wide = right - left, high = bottom - top;
    if (wide < 10 || high < 10) return;
    const perPixel = view.across / Math.min(wide, high);
    const west = view.x - wide * perPixel / 2, east = view.x + wide * perPixel / 2, south = view.y - high * perPixel / 2, north = view.y + high * perPixel / 2;
    setValues(Pesgo1, createMap(layer, [west, east], [south, north], COLUMNS, ROWS), [west, east], [south, north]);
    drawMap(Pesgo1, E, map, neighbors, { west, east, south, north }, perPixel, layer.reach, theme);
    Pesgo1.PeFunction.ReinitializeResetImage();
    // Longer numbers beside the grid make it smaller. Then one km would no longer have the same length in both directions.
    const now = Pesgo1.PeFunction.GetRectGraph();
    if (!again && (now.right - now.left !== wide || now.bottom - now.top !== high)) draw(Pesgo1, E, true);
    else measure(Pesgo1);
  }

  function show(Pesgo1: PesgoChart, E: PesgoEnums) {
    setLook(Pesgo1, E, look);
    setColors(Pesgo1, theme);
    // The area of the grid depends on the numbers beside it.
    if (!area) Pesgo1.PeFunction.ReinitializeResetImage();
    draw(Pesgo1, E);
  }

  function place(event: { clientX: number; clientY: number }): Place {
    const box = host.current!.getBoundingClientRect();
    const across = (event.clientX - box.left - area!.left) / area!.width, down = (event.clientY - box.top - area!.top) / area!.height;
    return { x: area!.minX + across * (area!.maxX - area!.minX), y: area!.maxY - down * (area!.maxY - area!.minY) };
  }

  /** The place under the mouse or between the fingers stays where it is. */
  function zoom(factor: number, x: number, y: number) {
    const box = host.current!.getBoundingClientRect(), { left, top, width, height } = area!;
    const right = x - box.left - left - width / 2, down = y - box.top - top - height / 2;
    setView(old => {
      const across = Math.min(Math.max(old.across * factor, CLOSEST), WIDEST), less = (old.across - across) / Math.min(width, height);
      return { x: old.x + right * less, y: old.y - down * less, across };
    });
  }

  const wheel = useRef<(event: WheelEvent) => void>(undefined);
  useEffect(() => { wheel.current = event => { if (area) zoom(Math.exp(event.deltaY * 0.0015), event.clientX, event.clientY); }; });
  useEffect(() => {
    const element = host.current!;
    // React listens to the wheel without the right to stop the page from scrolling.
    const turn = (event: WheelEvent) => {
      event.preventDefault();
      wheel.current!(event);
    };
    element.addEventListener('wheel', turn, { passive: false });
    return () => element.removeEventListener('wheel', turn);
  }, [host]);

  function start(part: 'from' | 'to' | 'line' | 'map') {
    return (event: PointerEvent<SVGElement>) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      (event.currentTarget.ownerSVGElement ?? event.currentTarget).setPointerCapture(event.pointerId);
      fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      drag.current = { part: fingers.current.size > 1 ? 'map' : part, x: event.clientX, y: event.clientY, line, view };
    };
  }

  function move(event: PointerEvent) {
    const before = fingers.current.get(event.pointerId);
    if (before && fingers.current.size === 2) {
      const [other] = [...fingers.current].filter(([id]) => id !== event.pointerId).map(([, finger]) => finger);
      const apart = (finger: { x: number; y: number }) => Math.hypot(finger.x - other.x, finger.y - other.y);
      const now = { x: event.clientX, y: event.clientY };
      zoom(Math.max(apart(before), 1) / Math.max(apart(now), 1), (now.x + other.x) / 2, (now.y + other.y) / 2);
      fingers.current.set(event.pointerId, now);
      drag.current = undefined;
      return;
    }
    if (!drag.current) {
      onMark(place(event));
      return;
    }
    const { part, line: { from, to }, view: old } = drag.current, km = old.across / Math.min(area!.width, area!.height);
    const x = (event.clientX - drag.current.x) * km, y = (drag.current.y - event.clientY) * km;
    const moved = (end: Place) => ({ x: end.x + x, y: end.y + y });
    if (part === 'map') setView({ ...old, x: old.x - x, y: old.y - y });
    else {
      const next = { from: part === 'to' ? from : moved(from), to: part === 'from' ? to : moved(to) };
      if (lengthOf(next) > 2) onLine(next);
    }
  }

  function stop(event: PointerEvent) {
    fingers.current.delete(event.pointerId);
    drag.current = undefined;
  }

  /** The drawing lies above the chart, so it hands a right click on. */
  function openMenu(event: MouseEvent) {
    event.preventDefault();
    host.current!.querySelector('canvas')!.dispatchEvent(new globalThis.MouseEvent('contextmenu', event.nativeEvent));
  }

  const perPixel = area && (area.maxX - area.minX) / area.width;
  const at = ({ x, y }: Place) => ({ x: (x - area!.minX) / perPixel!, y: (area!.maxY - y) / perPixel! });
  const value = mark && layer.at(Math.hypot(mark.x, mark.y), direction(mark.x, mark.y));
  const others = area ? neighbors.map(({ id, ...other }) => ({ id, at: at(other) }))
    .filter(other => other.at.x > 8 && other.at.x < area.width - 8 && other.at.y > 8 && other.at.y < area.height - 8) : [];
  return (
    <div className="map" ref={host}>
      <Pesgo
        ref={chart}
        className="chart"
        deps={[layer, look, map, view, theme]}
        onInit={(Pesgo1, E) => {
          enums.current = E;
          initialize(Pesgo1, E);
          show(Pesgo1, E);
          onCreate();
        }}
        onUpdate={show}
      />
      {area && perPixel && (
        <svg
          style={{ left: area.left, top: area.top, width: area.width, height: area.height, color: theme.section }}
          onPointerDown={start('map')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={() => onMark(undefined)} onContextMenu={openMenu}
        >
          {others.map(other => (
            <g key={other.id} className="station" transform={`translate(${other.at.x} ${other.at.y})`} onPointerDown={event => event.stopPropagation()} onClick={() => onStation(other.id)}>
              <circle r="9" />
              <circle r="3.5" />
              <text x="8" y="4">{other.id}</text>
            </g>
          ))}
          <circle className="radar" cx={at({ x: 0, y: 0 }).x} cy={at({ x: 0, y: 0 }).y} r="4" />
          <Stroke line={line} at={at} width={2} />
          <Stroke line={line} at={at} width={18} className="grip" onPointerDown={start('line')} />
          {(['from', 'to'] as const).map(end => (
            <g key={end} className="end" transform={`translate(${at(line[end]).x} ${at(line[end]).y})`} onPointerDown={start(end)}>
              <circle r="15" />
              <circle r="6" />
              <text x={at(line[end]).x > area.width - 24 ? -20 : 10} y="4">{end === 'from' ? 'A' : 'B'}</text>
            </g>
          ))}
          {mark && <circle className="mark" cx={at(mark).x} cy={at(mark).y} r="4" />}
        </svg>
      )}
      {mark && (
        <p className="readout">
          {value === NOTHING ? 'no echo' : describe(value!, look)}
          {', '}{Math.round(Math.hypot(mark.x, mark.y))} km {compass(direction(mark.x, mark.y))}
        </p>
      )}
    </div>
  );
}

const compass = (degrees: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];

function Stroke({ line, at, width, ...rest }: { line: Line; at: (place: Place) => Place; width: number; className?: string; onPointerDown?: (event: PointerEvent<SVGElement>) => void }) {
  const [from, to] = [at(line.from), at(line.to)];
  return <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={width} {...rest} />;
}

/** Borders, cities and a ring for each 100 km, as annotations of the chart. */
function drawMap(
  Pesgo1: PesgoChart, E: PesgoEnums, map: Map | undefined, neighbors: Place[], sight: { west: number; east: number; south: number; north: number },
  perPixel: number, reach: number, theme: Theme,
) {
  const { ThinSolidLine, MediumSolidLine, LineContinue, SmallDotSolid } = E.GraphAnnotationType;
  const xs: number[] = [], ys: number[] = [], types: number[] = [], colors: number[] = [], texts: [number, string][] = [];
  const add = (x: number, y: number, type: number, color: number) => {
    xs.push(x);
    ys.push(y);
    types.push(type);
    colors.push(color);
  };
  const [county, state, city] = [theme.county, theme.state, theme.city].map(chartColor);
  // Counties are only in the way when many of them are small.
  for (const lines of [false, true]) {
    if (!lines && perPixel > 1.2) continue;
    for (const { state: isState, points, west, east, south, north } of map?.lines ?? []) {
      if (isState !== lines || west > sight.east || east < sight.west || south > sight.north || north < sight.south) continue;
      for (let i = 0; i < points.length; i += 2) add(points[i], points[i + 1], i ? LineContinue : lines ? MediumSolidLine : ThinSolidLine, lines ? state : county);
    }
  }
  for (let radius = 100; radius < reach + 50; radius += 100) {
    for (let k = 0; k <= 90; k++) add(Math.sin(k / 45 * Math.PI) * radius, Math.cos(k / 45 * Math.PI) * radius, k ? LineContinue : ThinSolidLine, county);
  }
  // The largest cities first, where nothing else is written.
  const taken = [...neighbors];
  for (const { name, x, y } of map?.cities ?? []) {
    if (texts.length === 14) break;
    const free = x > sight.west + 10 * perPixel && x < sight.east - 70 * perPixel && y > sight.south + 12 * perPixel && y < sight.north - 12 * perPixel
      && taken.every(other => Math.abs(other.x - x) > 90 * perPixel || Math.abs(other.y - y) > 24 * perPixel);
    if (!free) continue;
    taken.push({ x, y });
    texts.push([xs.length, `|L${name}`]);
    add(x, y, SmallDotSolid, city);
  }
  const { Graph } = Pesgo1.PeAnnotation;
  Graph.X.clear();
  Graph.Text.clear();
  Graph.X.CopyFrom(Float64Array.from(xs), xs.length);
  Graph.Y.CopyFrom(Float64Array.from(ys), ys.length);
  Graph.Type.CopyFrom(Int32Array.from(types), types.length);
  Graph.Color.CopyFrom(Uint32Array.from(colors), colors.length);
  texts.forEach(([i, text]) => { Graph.Text[i] = text; });
}

function initialize(Pesgo1: PesgoChart, E: PesgoEnums) {
  prepareContour(Pesgo1, E, 'radar-map');
  Pesgo1.PeString.XAxisLabel = 'km from west to east';
  Pesgo1.PeString.YAxisLabel = 'km from south to north';
  Pesgo1.PeAnnotation.Show = Pesgo1.PeAnnotation.Graph.Show = true;
  Pesgo1.PeAnnotation.InFront = true;
  Pesgo1.PeAnnotation.Graph.TextSize = 90;
  Pesgo1.PeConfigure.ImageAdjustTop = 40;
}
