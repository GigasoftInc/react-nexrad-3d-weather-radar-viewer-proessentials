import type { PesgoChart, PesgoEnums } from 'proessentials-react';
import { NOTHING } from './geometry';
import type { Flat } from './grids';
import { prepareFlat } from './prepare';
import { createBands, type Look } from './products';

const BANDS = 43;

/** A chart that shows evenly spaced values as colors, drawn by the graphics card. */
export function prepareContour(Pesgo1: PesgoChart, E: PesgoEnums, name: string) {
  Pesgo1.PeConfigure.RenderEngine = E.RenderEngine.Direct3D;
  prepareFlat(Pesgo1, E, name);
  // Every row has the same x and every column the same y.
  Pesgo1.PeData.DuplicateDataX = E.DuplicateData.PointIncrement;
  Pesgo1.PeData.DuplicateDataY = E.DuplicateData.SubsetIncrement;
  Pesgo1.PeData.NullDataValueZ = NOTHING;
  Pesgo1.PePlot.Allow.ContourColors = true;
  Pesgo1.PePlot.Method = E.SGraphPlottingMethod.ContourColors;
  Pesgo1.PeData.ComputeShader = true;
  Pesgo1.PeConfigure.Composite2D3D = E.Composite2D3D.Foreground;
  Pesgo1.PeGrid.Configure.ManualScaleControlZ = E.ManualScaleControl.MinMax;
  Pesgo1.PeGrid.LineControl = E.GridLineControl.None;
}

export function setLook(Pesgo1: PesgoChart, E: PesgoEnums, { colors, digits }: Look) {
  Pesgo1.PeColor.SubsetColors.clear();
  Pesgo1.PeColor.SubsetShades.clear();
  createBands(colors, BANDS).forEach((color, i) => { Pesgo1.PeColor.SubsetColors[i] = color; });
  createBands(colors, BANDS, 0.55).forEach((color, i) => { Pesgo1.PeColor.SubsetShades[i] = color; });
  Pesgo1.PeGrid.Configure.ManualMinZ = colors[0][0];
  Pesgo1.PeGrid.Configure.ManualMaxZ = colors[colors.length - 1][0];
  Pesgo1.PeLegend.ContourLegendPrecision = [E.ContourLegendPrecision.ZeroDecimals, E.ContourLegendPrecision.OneDecimal, E.ContourLegendPrecision.TwoDecimals][digits];
  Pesgo1.PeFunction.Force3dxNewColors = true;
}

/** The first and the last value lie on the edges of the grid. */
export function setValues(Pesgo1: PesgoChart, { columns, rows, values }: Flat, [west, east]: [number, number], [south, north]: [number, number]) {
  const { PeData } = Pesgo1;
  const xs = Float32Array.from({ length: columns }, (_, i) => west + i / (columns - 1) * (east - west));
  const ys = Float32Array.from({ length: rows }, (_, i) => south + i / (rows - 1) * (north - south));
  if (PeData.Subsets !== rows || PeData.Points !== columns) {
    PeData.Subsets = rows;
    PeData.Points = columns;
    PeData.Y.CopyFrom(ys, 1, rows);
  } else ys.forEach((y, row) => { PeData.Y[row][0] = y; });
  PeData.X.CopyFrom(xs, 1, columns);
  PeData.Z.CopyFrom(values, rows, columns);
  const { Configure } = Pesgo1.PeGrid;
  Configure.ManualMinX = west;
  Configure.ManualMaxX = east;
  Configure.ManualMinY = south;
  Configure.ManualMaxY = north;
  Pesgo1.PeFunction.Force3dxVerticeRebuild = true;
}
