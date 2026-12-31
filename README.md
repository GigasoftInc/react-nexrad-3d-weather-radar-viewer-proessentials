# React 3D Weather Radar, a NEXRAD Level II Viewer with Charts

A weather radar in React and TypeScript that reads the raw NEXRAD Level II scans of 160 US radars in the browser, live from the open data of NOAA. It shows storms in 3D, cut open along a line, a map with counties and cities, the cross section, and a loop of the last scans.
The charts are drawn by the C++ engine of ProEssentials on WebGPU. There is no server and no key.

**See this repo live now in your browser:**
**[3D weather radar, live](https://gigasoft.com/react-3d-weather-radar-live-demo/)**. Nothing to install. Add a station to the address to begin with its latest scan, for example [#KTLX](https://gigasoft.com/react-3d-weather-radar-live-demo/#KTLX) for Oklahoma City.

![React weather radar: a squall line near Dallas in 3D, cut open to show its core, the reflectivity on a map with counties and cities, and the cross section from A to B](docs/React-3D-Weather-Radar-NEXRAD-Level-II-Viewer-ProEssentials.jpg)

- [React chart library](https://gigasoft.com/react-chart-library), what the library does
- [proessentials-react on npm](https://www.npmjs.com/package/proessentials-react)
- [28 React chart examples](https://github.com/GigasoftInc/react-chart-examples-typescript-proessentials), one file each: line, bar, pie, contour, real-time, 3D
- [React 3D surface chart](https://github.com/GigasoftInc/react-3d-surface-chart-webgpu-proessentials), 1.8 million points on WebGPU, or your own picture
- [React 3D animation of DNA repair](https://github.com/GigasoftInc/react-3d-animation-molecular-modeling-visualization-dna-repair-proessentials), a molecular model with four enzymes at work
- [React real-time 3D surface](https://github.com/GigasoftInc/react-realtime-3d-surface-spectrogram-webgpu-proessentials), a ripple tank and a 3D spectrogram, all points new in every picture
- [React CT and MRI viewer](https://github.com/GigasoftInc/react-ct-mri-dicom-nifti-viewer-proessentials), opens DICOM and NIfTI
- [React LiDAR viewer](https://github.com/GigasoftInc/react-lidar-point-cloud-viewer-las-laz-proessentials), opens LAS and LAZ, with map and cross section
- [React high performance chart](https://github.com/GigasoftInc/react-fastest-high-performance-chart-webgpu-proessentials), 100 million points, all new in every frame
- [React real-time heatmap](https://github.com/GigasoftInc/react-realtime-heatmap-spectrogram-proessentials), live audio spectrogram with microphone
- [React candlestick chart with trading signals](https://github.com/GigasoftInc/react-candlestick-chart-trading-signals-proessentials)
- [React 3D surface, heatmap and candlestick examples](https://github.com/GigasoftInc/proessentials-js-react-charts), a smaller start with four charts
- The same storm on a map in C#:
  [WPF](https://github.com/GigasoftInc/wpf-chart-nexrad-radar-reflectivity-proessentials),
  [WinForms](https://github.com/GigasoftInc/winforms-chart-nexrad-radar-proessentials),
  [WinUI](https://github.com/GigasoftInc/winui-chart-nexrad-radar-reflectivity-proessentials)

---

## Run it

```
git clone https://github.com/GigasoftInc/react-nexrad-3d-weather-radar-viewer-proessentials.git
cd react-nexrad-3d-weather-radar-viewer-proessentials
npm install
npm start
```

Then open the address it prints, in a browser with WebGPU, such as a current Chrome or Edge. It begins with a storm that is in the repo, 4.6 MB.

---

## Live radar

Choose a station, or click on another radar on the map. The scan comes straight from the storage of NOAA to the browser and is a few minutes old. When the radar has finished the next one, it appears by itself.

**Where is weather now?** asks all 160 radars for the size of their last file, in about 3 seconds. Rain makes a file large, a clear sky packs to nearly nothing.

The loop needs only the beginning of each file, because the lowest turn of the antenna comes first. That is about a fifth of the bytes:

```ts
fetch(url, { headers: { Range: `bytes=0-${first - 1}` } })
```

The storage is the public bucket `unidata-nexrad-level2` at Amazon. It has all scans since 1991, `src/archive.ts` has the names and the list. To see an old storm, download a file and open it.

---

## Reading Level II

`src/level2.ts` and `src/bunzip.ts` read the files without other packages, in a web worker:

| | |
| --- | --- |
| Files | Archive II from 1991 to today: message 31 and the older message 1, packed with bzip2, with gzip, or not at all |
| Radars | WSR-88D, and the terminal radars at airports |
| Products | Reflectivity, velocity, spectrum width, differential reflectivity, correlation, differential phase |
| Time | 0.5 to 3 seconds for a scan. The largest one here, a hurricane, has 88 MB unpacked. Measured in Chrome on a GeForce RTX 3090 |
| Damaged files | The parts that can be read are shown |

The values were compared with the grid of the C# examples above, 360,000 places, without a difference.

---

## The storm in 3D

`src/storm.ts` fills the air above the radar with 6 million cells: each turn of the antenna is a cone, and between two of them the values are mixed. The beam bends with the air, as in the formulas of the National Weather Service.
`src/surface.ts` finds the surface around all places with at least a level, for example 40 dBZ. The chart gets its triangles:

```ts
Pe3do1.PePlot.PolyMode = E.PolyMode.PolygonData;

const block = Pe3do1.PeData.TriangleData.alloc(count);
// ... nine coordinates and one color for each triangle ...
Pe3do1.PeData.TriangleData.commit(block, count);
Pe3do1.PeData.ComputeShader = true;
Pe3do1.PeFunction.Force3dxVerticeRebuild = true;
Pe3do1.PeFunction.ReinitializeResetImage();
```

The line from A to B on the map is one object in React state. The storm is taken away on its right side, and the open side shows the cross section.

## The map

The map is a contour chart with 640 x 480 values, new for each picture while you move or zoom it. So it is as sharp as the radar at every distance, down to the single gates of 250 m:

```ts
Pesgo1.PeData.DuplicateDataX = E.DuplicateData.PointIncrement;
Pesgo1.PeData.DuplicateDataY = E.DuplicateData.SubsetIncrement;
Pesgo1.PePlot.Method = E.SGraphPlottingMethod.ContourColors;
Pesgo1.PeData.ComputeShader = true;
```

Borders, cities and rings are annotations of the chart, so an exported picture has them too.

---

## What is in it

| file | shows |
| --- | --- |
| `src/App.tsx` | The page and the shared state, the file to read first |
| `src/StormChart.tsx`, `src/MapChart.tsx`, `src/SectionChart.tsx`, `src/ProfileChart.tsx` | One component for each chart |
| `src/level2.ts`, `src/bunzip.ts` | The reader for the files of the radars |
| `src/geometry.ts`, `src/grids.ts` | From beams to places: map, cross section, and the values above one place |
| `src/storm.ts`, `src/surface.ts` | The block of cells and its surface |
| `src/archive.ts`, `src/stations.ts` | The storage of NOAA, and all stations |
| `src/radar.worker.ts`, `src/useRadar.ts`, `src/useLoop.ts` | The web worker, and the hooks that talk to it |
| `src/products.ts`, `src/contour.ts` | The colors, those of the National Weather Service for reflectivity, and the setup of the two flat charts |
| `src/map.ts`, `public/data` | Borders, cities and the first storm |

It works with Strict Mode, with React 18 and 19, and with Next.js. In Next.js, load the page as a client component and begin the paths in `src/map.ts` and `src/useRadar.ts` with a slash.

---

## Controls

| Input | Action |
| --- | --- |
| Drag on the map | Moves it |
| Mouse wheel or two fingers on the map | Zooms, down to 15 km |
| Drag the line, or A or B | Moves the cross section, and opens the storm there |
| Click on another radar | Opens its latest scan |
| Beam | The turns of the antenna, from the lowest to the highest |
| 3D from | The level of the surface in dBZ |
| Heights | Stretches the heights, 1 is the real scale |
| Mouse on the map or in the cross section | The value, and all beams above this place |
| Drag in 3D | Turns the storm, with the shift key it moves it |
| Mouse wheel in 3D | Zooms |
| Double click in 3D | Starts and stops a rotation |
| Right click on a chart | Export as PNG or JPG, print, titles |

---

## Data

Radar: National Weather Service, NOAA, public domain. The [NEXRAD archive](https://registry.opendata.aws/noaa-nexrad/) is part of the NOAA Open Data Dissemination program, Unidata keeps the storage. NOAA has not endorsed this project.
Borders: U.S. Census Bureau. Cities: Natural Earth. Details in [public/data](public/data/README.md).

**Not for decisions about safety.** The scans can be late or missing, and velocity is shown as it was measured, so faster wind than the radar can tell appears with the wrong sign. Warnings are at [weather.gov](https://www.weather.gov/).

## License

The chart engine of ProEssentials is free for commercial use under USD 250,000 annual revenue, see [PEJS-LICENSE.md](PEJS-LICENSE.md) and [gigasoft.com/license](https://gigasoft.com/license).
Above that it needs a license, perpetual and royalty free. `proessentials-react` is under the MIT license, see also [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
