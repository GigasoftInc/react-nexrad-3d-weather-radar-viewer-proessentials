import { Pesgo, type PesgoChart, type PesgoEnums } from 'proessentials-react';
import { columnAt, NOTHING, type Layer, type Place } from './geometry';
import { TOP } from './grids';
import { prepareFlat, setColors } from './prepare';
import { chartColor, type Look } from './products';
import { useTheme } from './theme';

/** The number that means no value in this chart. */
const NONE = -9999999;

interface Props {
  layers: Layer[];
  look: Look;
  place: Place;
  onCreate: () => void;
}

/** All turns of the antenna above one place on the ground: the value to the right, the height upwards. */
export function ProfileChart({ layers, look, place, onCreate }: Props) {
  const theme = useTheme();

  function show(Pesgo1: PesgoChart) {
    const column = columnAt(layers, place.x, place.y).filter(({ value, height }) => value !== NOTHING && height <= TOP);
    Pesgo1.PeData.Points = Math.max(column.length, 1);
    Pesgo1.PeData.X[0][0] = Pesgo1.PeData.Y[0][0] = NONE;
    column.forEach(({ value, height }, i) => {
      Pesgo1.PeData.X[0][i] = value;
      Pesgo1.PeData.Y[0][i] = height;
    });
    const { Configure } = Pesgo1.PeGrid;
    Configure.ManualMinX = look.colors[0][0];
    Configure.ManualMaxX = look.colors[look.colors.length - 1][0];
    Pesgo1.PeString.XAxisLabel = look.unit ? `${look.name} (${look.unit})` : look.name;
    Pesgo1.PeColor.SubsetColors[0] = chartColor(theme.area);
    setColors(Pesgo1, theme);
    Pesgo1.PeFunction.ReinitializeResetImage();
  }

  return (
    <Pesgo
      className="chart"
      deps={[layers, look, place, theme]}
      onInit={(Pesgo1, E) => {
        initialize(Pesgo1, E);
        show(Pesgo1);
        onCreate();
      }}
      onUpdate={show}
    />
  );
}

function initialize(Pesgo1: PesgoChart, E: PesgoEnums) {
  Pesgo1.PeData.Subsets = 1;
  Pesgo1.PePlot.Method = E.SGraphPlottingMethod.PointsPlusLine;
  prepareFlat(Pesgo1, E, 'profile');
  Pesgo1.PePlot.SubsetPointTypes[0] = E.PointType.DotSolid;
  Pesgo1.PePlot.SubsetLineTypes[0] = E.LineType.MediumSolid;
  Pesgo1.PePlot.PointSize = E.PointSize.Medium;
  Pesgo1.PeGrid.Configure.ManualMinY = 0;
  Pesgo1.PeGrid.Configure.ManualMaxY = TOP;
  Pesgo1.PeString.YAxisLabel = 'Height (km)';
  Pesgo1.PeConfigure.ImageAdjustTop = 60;
}
