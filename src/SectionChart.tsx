import { useMemo, useRef, type PointerEvent } from 'react';
import { Pesgo, type PesgoChart, type PesgoEnums } from 'proessentials-react';
import { prepareContour, setLook, setValues } from './contour';
import { NOTHING, type Layer, type Place } from './geometry';
import { createSection, lengthOf, TOP, type Line } from './grids';
import { setColors } from './prepare';
import { describe, type Look } from './products';
import { useTheme } from './theme';
import { useArea } from './useArea';

const COLUMNS = 700, ROWS = 145;

interface Props {
  layers: Layer[];
  look: Look;
  line: Line;
  /** The place under the mouse, for the other charts. */
  mark?: Place;
  onMark: (place?: Place) => void;
  onCreate: () => void;
}

/** The air above the line, from A to B. */
export function SectionChart({ layers, look, line, mark, onMark, onCreate }: Props) {
  const theme = useTheme();
  const chart = useRef<PesgoChart>(null);
  const { host, area, measure } = useArea(chart);
  const height = useRef(0);
  const section = useMemo(() => createSection(layers, line, COLUMNS, ROWS, look.unit === 'dBZ'), [layers, line, look]);
  const length = lengthOf(line);

  function show(Pesgo1: PesgoChart, E: PesgoEnums) {
    setLook(Pesgo1, E, look);
    setColors(Pesgo1, theme);
    setValues(Pesgo1, section, [0, length], [0, TOP]);
    Pesgo1.PeFunction.ReinitializeResetImage();
    measure(Pesgo1);
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    if (!area) return;
    const box = event.currentTarget.getBoundingClientRect();
    const along = (event.clientX - box.left - area.left) / area.width, down = (event.clientY - box.top - area.top) / area.height;
    if (along < 0 || along > 1 || down < 0 || down > 1) {
      onMark(undefined);
      return;
    }
    height.current = (1 - down) * TOP;
    const { from, to } = line;
    onMark({ x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along });
  }

  // How far along the line the mark is. Beside the line it is not in this picture.
  const { from, to } = line, ahead = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const along = mark && (mark.x - from.x) * ahead.x + (mark.y - from.y) * ahead.y, beside = mark && Math.abs((mark.x - from.x) * ahead.y - (mark.y - from.y) * ahead.x);
  const inside = along !== undefined && beside! < 0.01 && along >= 0 && along <= length;
  const value = inside ? section.values[Math.round(height.current / TOP * (ROWS - 1)) * COLUMNS + Math.round(along / length * (COLUMNS - 1))] : undefined;
  return (
    <div className="cut" ref={host} onPointerMove={point} onPointerDown={point} onPointerLeave={() => onMark(undefined)}>
      <Pesgo
        ref={chart}
        className="chart"
        deps={[section, look, length, theme]}
        onInit={(Pesgo1, E) => {
          prepareContour(Pesgo1, E, 'cross-section');
          Pesgo1.PeString.XAxisLabel = 'km from A to B';
          Pesgo1.PeString.YAxisLabel = 'Height (km)';
          Pesgo1.PeConfigure.ImageAdjustTop = 60;
          show(Pesgo1, E);
          onCreate();
        }}
        onUpdate={show}
      />
      {area && inside && (
        <svg style={{ left: area.left, top: area.top, width: area.width, height: area.height, color: theme.section }}>
          <line x1={along / length * area.width} y1={0} x2={along / length * area.width} y2={area.height} strokeWidth="1.5" />
        </svg>
      )}
      {inside && <p className="readout">{value === NOTHING ? 'no echo' : describe(value!, look)}, {height.current.toFixed(1)} km high</p>}
    </div>
  );
}
