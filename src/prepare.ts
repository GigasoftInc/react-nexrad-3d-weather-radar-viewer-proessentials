import type { Pe3doChart, Pe3doEnums, PesgoChart, PesgoEnums } from 'proessentials-react';
import { chartColor } from './products';
import type { Theme } from './theme';

/** The number that means no value. 0 is a place and a height like any other. */
const NOTHING = -9999999;

/** The look that all charts share. */
export function prepare(chart: PesgoChart | Pe3doChart, E: PesgoEnums | Pe3doEnums) {
  chart.PeData.NullDataValueX = chart.PeData.NullDataValue = NOTHING;
  chart.PeString.MainTitle = chart.PeString.SubTitle = '';
  chart.PeColor.BitmapGradientMode = false;
  chart.PeColor.QuickStyle = E.QuickStyle.DarkNoBorder;
  chart.PeConfigure.BorderTypes = E.TABorder.NoBorder;
  chart.PeFont.Fixed = true;
  chart.PeFont.FontSize = E.FontSize.Medium;
  chart.PeLegend.Show = false;
  chart.PeUserInterface.Allow.FocalRect = false;
  chart.PeConfigure.PrepareImages = true;
  chart.PeConfigure.CacheBmp = true;
}

/** For the flat charts: fixed axes, and a drag does what the app wants. */
export function prepareFlat(Pesgo1: PesgoChart, E: PesgoEnums, name: string) {
  prepare(Pesgo1, E);
  Pesgo1.PePlot.DataShadows = E.DataShadows.None;
  Pesgo1.PeGrid.GridBands = false;
  Pesgo1.PeGrid.Configure.ManualScaleControlX = E.ManualScaleControl.MinMax;
  Pesgo1.PeGrid.Configure.ManualScaleControlY = E.ManualScaleControl.MinMax;
  Pesgo1.PeUserInterface.Allow.Zooming = E.AllowZooming.None;
  prepareMenu(Pesgo1, E, name);
}

/** The menu of a chart, with a right click: export, print, fonts, titles. The name is for the exported files. */
export function prepareMenu(chart: PesgoChart | Pe3doChart, E: PesgoEnums | Pe3doEnums, name: string) {
  const { Dialog, Menu } = chart.PeUserInterface;
  Dialog.Color = false;
  Dialog.ExportFileDef = name;
  Menu.QuickStyle = Menu.ViewingStyle = Menu.PlotMethod = Menu.DataShadow = Menu.MarkDataPoints = Menu.ShowLegend = Menu.DataPrecision = E.MenuControl.Hide;
}

export function setColors({ PeColor }: PesgoChart | Pe3doChart, { background, text }: Theme) {
  PeColor.Desk = PeColor.GraphBackground = chartColor(background);
  PeColor.GraphForeground = PeColor.Text = chartColor(text);
}
