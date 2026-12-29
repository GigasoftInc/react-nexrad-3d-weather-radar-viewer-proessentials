import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PesgoChart } from 'proessentials-react';

/** Where the grid stands inside a chart, in pixels, and the values at its edges. */
export interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Measures the grid of a chart for elements that lie above it. Calls back when the element of the chart has another size. */
export function useArea(chart: RefObject<PesgoChart | null>, onResize?: (chart: PesgoChart) => void) {
  const host = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Area>();
  const resize = useRef(onResize);
  useEffect(() => { resize.current = onResize; });

  function measure({ PeFunction, PeGrid: { Configure } }: PesgoChart) {
    const { left, top, right, bottom } = PeFunction.GetRectGraph();
    setArea({
      left, top, width: right - left, height: bottom - top,
      minX: Configure.ManualMinX, maxX: Configure.ManualMaxX, minY: Configure.ManualMinY, maxY: Configure.ManualMaxY,
    });
  }

  useEffect(() => {
    // After the chart has taken its new size.
    const observer = new ResizeObserver(() => requestAnimationFrame(() => {
      if (!chart.current) return;
      resize.current?.(chart.current);
      measure(chart.current);
    }));
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [chart]);

  return { host, area, measure };
}
