/**
 * The uPlot host: the only module that constructs a uPlot. A plot mounts once its element has a real box,
 * follows the element's size, redraws on a theme switch and is safe to destroy at any point.
 */
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { onThemeChange } from './theme';

export type PlotData = uPlot.AlignedData;
export type PlotOptions = Omit<uPlot.Options, 'width' | 'height'>;

/** Smallest host box (CSS px) a plot mounts into; below it the host has not laid out yet. */
const MIN_PX = 8;

export interface Plot {
  /** The live uPlot, or null until the host has a box and after destroy. */
  readonly u: uPlot | null;
  /**
   * Swap the data. `resetScales` false (default) keeps the current windows, so a live push never
   * rescales. Pass true for a new window or dataset. Safe before the plot mounts.
   */
  setData(data: PlotData, resetScales?: boolean): void;
  /** Repaint and re-converge the axes (theme colours, gutter widths) without re-scaling: the y window stays. */
  redraw(): void;
  /** Tear down; idempotent, and safe before mount. */
  destroy(): void;
}

/** Mounts a uPlot into `host` as soon as the host has a box; the handle is usable before that. */
export function mountPlot(host: HTMLElement, opts: PlotOptions, data: PlotData): Plot {
  let u: uPlot | null = null;
  let latest = data;
  let frame = 0;
  let dead = false;
  const ro = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (u && w >= MIN_PX && h >= MIN_PX) u.setSize({ width: w, height: h });
  });
  // `redraw(false, true)`: the default `redraw()` re-writes x, which autoscales every y scale and drops the fitted range.
  const repaint = () => u?.redraw(false, true);
  const unTheme = onThemeChange(repaint);

  const create = () => {
    frame = 0;
    if (dead) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < MIN_PX || h < MIN_PX) {
      frame = requestAnimationFrame(create);
      return;
    }
    u = new uPlot({ ...opts, width: w, height: h }, latest, host);
    ro.observe(host);
  };
  create();

  return {
    get u() {
      return u;
    },
    setData(d, resetScales = false) {
      latest = d;
      if (!u) return;
      u.setData(d, resetScales);
      // uPlot paints a data swap only on a scale reset; without one, repaint and keep the windows.
      if (!resetScales) repaint();
    },
    redraw: repaint,
    destroy() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      unTheme();
      try {
        u?.destroy();
      } catch {
        /* host already detached */
      }
      u = null;
    },
  };
}

/**
 * Preact binding for `mountPlot`. The plot is rebuilt only when `shape` changes (series set, panes,
 * scale kind); `build` is read at that moment. A data change is pushed with `setData`, no rescale.
 */
export function usePlot(hostRef: RefObject<HTMLElement>, build: () => PlotOptions, data: PlotData, shape: unknown): RefObject<Plot | null> {
  const plot = useRef<Plot | null>(null);
  const latest = useRef(data);
  latest.current = data;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const p = mountPlot(host, build(), latest.current);
    plot.current = p;
    return () => {
      plot.current = null;
      p.destroy();
    };
  }, [shape]);

  useLayoutEffect(() => {
    plot.current?.setData(data);
  }, [data]);

  return plot;
}
