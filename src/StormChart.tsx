import { useEffect, useRef } from 'react';
import { Pe3do, type Pe3doChart, type Pe3doEnums } from 'proessentials-react';
import { direction, NOTHING, type Layer } from './geometry';
import { createSection, lengthOf, TOP, type Line } from './grids';
import type { Map } from './map';
import { prepare, prepareMenu } from './prepare';
import { chartColor, createColors, PRODUCTS, type Look } from './products';
import { TRIANGLE_SIZE, TriangleList } from './surface';
import { useTheme } from './theme';
import type { Surface } from './useRadar';

/** Km above the radar, and the color of the surface there. */
export const HEIGHTS: [number, string][] = [[0, '#1e50c8'], [3, '#1eaadc'], [6, '#3cc86e'], [9, '#f0dc46'], [12, '#f58228'], [15, '#dc283c'], [18, '#fac8fa']];

/** The solid goes from -30 to 30 in the space of the chart. */
const EDGE = 30;

interface Props {
  surface: Surface;
  /** The turns of the antenna with the reflectivity, the lowest one lies on the ground. */
  rain: Layer[];
  /** What the open side shows. */
  layers: Layer[];
  look: Look;
  line: Line;
  /** Whether the storm is open at the line. */
  open: boolean;
  /** How much heights are stretched. */
  stretch: number;
  map?: Map;
}

/** The triangles in the memory of the chart. */
type Block = ReturnType<Pe3doChart['PeData']['TriangleData']['alloc']>;

/** The storm in 3D, open at the line of the cross section. A drag turns it, the mouse wheel zooms, a drag with the shift key moves it. */
export function StormChart({ surface, rain, layers, look, line, open, stretch, map }: Props) {
  const theme = useTheme();
  const memory = useRef<Block>(undefined);
  const ground = useRef<{ rain: Layer[]; reach: number; shade: number; list: TriangleList }>(undefined);

  useEffect(() => () => {
    memory.current?.free();
    memory.current = undefined;
  }, []);

  function show(Pe3do1: Pe3doChart, E: Pe3doEnums, control: PeControl) {
    const { reach, floats } = surface, perKm = EDGE / reach, up = perKm * stretch, floor = -TOP / 2 * up;
    const shade = theme.ground;
    if (ground.current?.rain !== rain || ground.current.reach !== reach || ground.current.shade !== shade) ground.current = { rain, reach, shade, list: createGround(rain[0], reach, shade) };
    const curtain = open ? createCurtain(layers, look, line) : new TriangleList(1);
    const parts = [floats, ground.current.list.floats.subarray(0, ground.current.list.count * TRIANGLE_SIZE), curtain.floats.subarray(0, curtain.count * TRIANGLE_SIZE)];
    // A cut triangle can become two.
    const most = parts.reduce((sum, part) => sum + part.length / TRIANGLE_SIZE, 0) + floats.length / TRIANGLE_SIZE * 0.1 + 1000 | 0;
    if (!memory.current || memory.current.count < most) {
      memory.current?.free();
      memory.current = Pe3do1.PeData.TriangleData.alloc(most);
    }
    const engine = (control as unknown as { m: { HEAPU8: Uint8Array } }).m;
    const target = new Float32Array(engine.HEAPU8.buffer, memory.current.ptr, memory.current.count * TRIANGLE_SIZE), tint = new Uint32Array(target.buffer, target.byteOffset, target.length);
    const colorOf = createColors(HEIGHTS), heights = Array.from({ length: TOP * 4 + 1 }, (_, i) => colorOf(i / 4));
    let count = 0;
    /** Copies one corner from km to the space of the chart. */
    const put = (at: number, x: number, y: number, z: number) => {
      target[at] = x * perKm;
      target[at + 1] = floor + y * up;
      target[at + 2] = z * perKm;
    };

    // On the right side of the line from A to B the storm is taken away.
    const length = lengthOf(line), ax = (line.to.y - line.from.y) / length, az = -(line.to.x - line.from.x) / length, zero = line.from.x * ax + line.from.y * az;
    const side = [0, 0, 0];
    for (let i = 0; i < floats.length && count < most - 2; i += TRIANGLE_SIZE) {
      let away = 0;
      if (open) {
        for (let k = 0; k < 3; k++) {
          side[k] = floats[i + k * 3] * ax + floats[i + k * 3 + 2] * az - zero;
          if (side[k] > 0) away++;
        }
        if (away === 3) continue;
      }
      const color = heights[Math.min(Math.max(Math.round((floats[i + 1] + floats[i + 4] + floats[i + 7]) / 3 * 4), 0), TOP * 4)];
      // The corners on this side, and the places where the edges cross the line: three or four.
      const corners: number[] = [];
      for (let k = 0; k < 3 && away; k++) {
        const from = i + k * 3, to = i + (k + 1) % 3 * 3, next = (k + 1) % 3, part = side[k] / (side[k] - side[next]);
        if (side[k] <= 0) corners.push(floats[from], floats[from + 1], floats[from + 2]);
        if (side[k] > 0 !== side[next] > 0) for (let axis = 0; axis < 3; axis++) corners.push(floats[from + axis] + (floats[to + axis] - floats[from + axis]) * part);
      }
      for (let k = 6; k < (away ? corners.length : 9); k += 3) {
        const at = count++ * TRIANGLE_SIZE, source = away ? corners : floats, start = away ? 0 : i;
        put(at, source[start], source[start + 1], source[start + 2]);
        put(at + 3, source[start + k - 3], source[start + k - 2], source[start + k - 1]);
        put(at + 6, source[start + k], source[start + k + 1], source[start + k + 2]);
        tint[at + 9] = color;
      }
    }
    for (const part of parts.slice(1)) {
      const colors = new Uint32Array(part.buffer, part.byteOffset, part.length);
      for (let i = 0; i < part.length && count < most; i += TRIANGLE_SIZE) {
        const at = count++ * TRIANGLE_SIZE;
        for (let k = 0; k < 9; k += 3) put(at + k, part[i + k], part[i + k + 1], part[i + k + 2]);
        tint[at + 9] = colors[i + 9];
      }
    }

    Pe3do1.PeData.TriangleData.commit(memory.current as Parameters<Pe3doChart['PeData']['TriangleData']['commit']>[0], count);
    // It needs the triangles to be there.
    Pe3do1.PeData.ComputeShader = true;
    Pe3do1.PeFunction.Force3dxVerticeRebuild = true;
    const { PeColor } = Pe3do1;
    PeColor.Desk = PeColor.GraphBackground = chartColor(theme.background);
    PeColor.Text = chartColor(theme.text);
    drawLines(Pe3do1, E, map, line, reach, floor, up, chartColor(theme.section), chartColor(theme.area));
    Pe3do1.PeFunction.ReinitializeResetImage();
  }

  return (
    <Pe3do
      className="chart"
      deps={[surface, rain, layers, look, line, open, stretch, map, theme]}
      onInit={(Pe3do1, E, control) => {
        initialize(Pe3do1, E);
        show(Pe3do1, E, control);
      }}
      onUpdate={show}
    />
  );
}

/** The lowest turn of the antenna on the ground, a bit darker than on the map. */
function createGround(layer: Layer, reach: number, shade: number) {
  const list = new TriangleList(1 << 17), colorOf = createColors(PRODUCTS.REF.colors, shade), colors: number[] = [];
  for (let z = -reach; z < reach; z++) {
    for (let x = -reach; x < reach; x++) {
      const distance = Math.hypot(x + 0.5, z + 0.5);
      if (distance > reach) continue;
      const value = layer.at(distance, direction(x + 0.5, z + 0.5));
      if (value === NOTHING || value < 5) continue;
      list.add(x, 0, z, x, 0, z + 1, x + 1, 0, z + 1);
      list.add(x, 0, z, x + 1, 0, z + 1, x + 1, 0, z);
      colors.push(colorOf(value), colorOf(value));
    }
  }
  setTints(list, colors);
  return list;
}

/** The cross section, standing on its line. */
function createCurtain(layers: Layer[], look: Look, line: Line) {
  const columns = Math.min(Math.max(Math.round(lengthOf(line) * 2), 40), 600), rows = 73, { values } = createSection(layers, line, columns, rows, look.unit === 'dBZ');
  const list = new TriangleList(1 << 16), colorOf = createColors(look.colors), colors: number[] = [], isRain = look === PRODUCTS.REF;
  const { from, to } = line, dx = (to.x - from.x) / (columns - 1), dz = (to.y - from.y) / (columns - 1), step = TOP / (rows - 1);
  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const value = values[row * columns + column];
      if (value === NOTHING || (isRain && value < 5)) continue;
      const [x, z, y] = [from.x + column * dx, from.y + column * dz, row * step];
      list.add(x, y, z, x, y + step, z, x + dx, y + step, z + dz);
      list.add(x, y, z, x + dx, y + step, z + dz, x + dx, y, z + dz);
      colors.push(colorOf(value), colorOf(value));
    }
  }
  setTints(list, colors);
  return list;
}

function setTints(list: TriangleList, colors: number[]) {
  const tints = new Uint32Array(list.floats.buffer);
  colors.forEach((color, i) => { tints[i * TRIANGLE_SIZE + 9] = color; });
}

function initialize(Pe3do1: Pe3doChart, E: Pe3doEnums) {
  Pe3do1.PeConfigure.RenderEngine = E.RenderEngine.Direct3D;
  prepare(Pe3do1, E);
  prepareMenu(Pe3do1, E, 'storm');
  Pe3do1.PePlot.PolyMode = E.PolyMode.PolygonData;
  Pe3do1.PePlot.Method = E.ThreeDGraphPlottingMethod.Two;
  Pe3do1.PePlot.Allow.WireFrame = false;
  Pe3do1.PeGrid.Option.ShowXAxis = Pe3do1.PeGrid.Option.ShowYAxis = Pe3do1.PeGrid.Option.ShowZAxis = E.ShowAxis.Empty;

  // The axes have the space of TriangleData, so the lines on the ground use the same places.
  const { Configure, Option } = Pe3do1.PeGrid;
  Configure.ManualScaleControlX = Configure.ManualScaleControlY = Configure.ManualScaleControlZ = E.ManualScaleControl.MinMax;
  Configure.ManualMinX = Configure.ManualMinY = Configure.ManualMinZ = -EDGE;
  Configure.ManualMaxX = Configure.ManualMaxY = Configure.ManualMaxZ = EDGE;
  Option.GridAspectX = Option.GridAspectY = Option.GridAspectZ = EDGE / 10;

  Pe3do1.PeFunction.SetLight(0, 4, 3.5, 6.5);
  Pe3do1.PePlot.Option.LightStrength = 0.5;
  Pe3do1.PePlot.Option.BackLight = 100;
  Pe3do1.PePlot.Option.DxFitControlShape = false;
  Pe3do1.PePlot.Option.DxZoom = 3;
  Pe3do1.PePlot.Option.DxViewportY = -0.25;
  Pe3do1.PePlot.Option.DxViewportPanFactor = 4;

  const { Menu, Scrollbar } = Pe3do1.PeUserInterface;
  Menu.ShowWireFrame = Menu.Rotation = E.MenuControl.Hide;
  Pe3do1.PeUserInterface.HotSpot.Data = false;
  Pe3do1.PeUserInterface.Cursor.PromptTracking = false;
  Scrollbar.HorzScrollBar = Scrollbar.VertScrollBar = false;
  Scrollbar.MouseDraggingX = Scrollbar.MouseDraggingY = true;
  Scrollbar.DegreeOfRotation = 180;
  Scrollbar.ViewingHeight = 28;
  Scrollbar.ScrollSmoothness = Scrollbar.MouseWheelZoomSmoothness = 4;
  Scrollbar.MouseWheelZoomFactor = 3;
  Pe3do1.PeAnnotation.Show = Pe3do1.PeAnnotation.Graph.Show = true;
}

/** State lines and the line from A to B on the ground, and a frame where the storm is cut. */
function drawLines(Pe3do1: Pe3doChart, E: Pe3doEnums, map: Map | undefined, line: Line, reach: number, floor: number, up: number, section: number, state: number) {
  const { ThinSolidLine, ThickSolidLine, LineContinue } = E.GraphAnnotationType, perKm = EDGE / reach;
  const xs: number[] = [], ys: number[] = [], zs: number[] = [], types: number[] = [], colors: number[] = [];
  const add = (x: number, y: number, z: number, type: number, color: number) => {
    xs.push(x * perKm);
    ys.push(floor + y * up);
    zs.push(z * perKm);
    types.push(type);
    colors.push(color);
  };
  for (const { state: isState, points } of map?.lines ?? []) {
    if (!isState) continue;
    let drawing = false;
    for (let i = 0; i < points.length; i += 2) {
      const inside = Math.hypot(points[i], points[i + 1]) < reach;
      if (inside) add(points[i], 0.05, points[i + 1], drawing ? LineContinue : ThinSolidLine, state);
      drawing = inside;
    }
  }
  for (let k = 0; k <= 120; k++) add(Math.sin(k / 60 * Math.PI) * reach, 0, Math.cos(k / 60 * Math.PI) * reach, k ? LineContinue : ThinSolidLine, state);
  const { from, to } = line;
  [[from, 0], [from, TOP], [to, TOP], [to, 0], [from, 0]].forEach(([place, height], k) => add((place as Line['from']).x, height as number, (place as Line['from']).y, k ? LineContinue : ThickSolidLine, section));
  const { Graph } = Pe3do1.PeAnnotation;
  Graph.X.clear();
  Graph.X.CopyFrom(Float64Array.from(xs), xs.length);
  Graph.Y.CopyFrom(Float64Array.from(ys), ys.length);
  Graph.Z.CopyFrom(Float64Array.from(zs), zs.length);
  Graph.Type.CopyFrom(Int32Array.from(types), types.length);
  Graph.Color.CopyFrom(Uint32Array.from(colors), colors.length);
  Pe3do1.PeFunction.Force3dxAnnotVerticeRebuild = true;
}
