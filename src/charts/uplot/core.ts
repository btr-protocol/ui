/**
 * The uPlot host: the only module that constructs a uPlot. A plot mounts once its element has a real box,
 * follows the element's size, redraws on a theme switch and is safe to destroy at any point.
 */
import type uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type Range, keepX, writeX } from './interact';
import { loadUPlot, uplotLib } from './lib';
import { onThemeChange } from './theme';

export type PlotData = uPlot.AlignedData;
export type PlotOptions = Omit<uPlot.Options, 'width' | 'height'>;

/** Smallest host box (CSS px) a plot mounts into; below it the host has not laid out yet. */
const MIN_PX = 8;

export interface Plot {
  /** The live uPlot, or null until the host has a box and after destroy. */
  readonly u: uPlot | null;
  /**
   * Swap the data and keep the x window (`fit` sets a new one). The swap and the x write share one batch,
   * so the visible range and every value range re-run on the new data. Safe before the plot mounts.
   */
  setData(data: PlotData, fit?: Range): void;
  /** Repaint and re-converge the axes (theme colours, gutter widths) without re-scaling: the windows stay. */
  redraw(): void;
  /** Tear down; idempotent, and safe before mount. */
  destroy(): void;
}

/** Time ticks fall on UTC boundaries, matching the UTC labels (uPlot splits in local time by default). */
const utc = (ts: number): Date => uplotLib()!.tzDate(new Date(ts * 1e3), 'Etc/UTC');

/** Mounts a uPlot into `host` once the library has loaded and the host has a box; the handle is usable before that.
 *  `onFail` gets a library load failure (an `ImportFailure` from the app's guard) unless the plot was destroyed first. */
export function mountPlot(host: HTMLElement, opts: PlotOptions, data: PlotData, onFail?: (e: Error) => void): Plot {
  let u: uPlot | null = null;
  let latest = data;
  let frame = 0;
  let dead = false;
  const ro = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (u && w >= MIN_PX && h >= MIN_PX) u.setSize({ width: w, height: h });
  });
  // Repaint only: no x write, so no range fn runs and every window stays.
  const repaint = () => u?.redraw(false, true);
  const unTheme = onThemeChange(repaint);

  const create = () => {
    frame = 0;
    if (dead) return;
    const U = uplotLib();
    if (!U) {
      loadUPlot().then(create, (e: unknown) => {
        if (dead) return;
        if (onFail) onFail(e instanceof Error ? e : new Error(String(e)));
        else console.error('[chart] uPlot did not load', e);
      });
      return;
    }
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < MIN_PX || h < MIN_PX) {
      frame = requestAnimationFrame(create);
      return;
    }
    u = new U({ tzDate: utc, ...opts, width: w, height: h }, latest, host);
    ro.observe(host);
  };
  create();

  return {
    get u() {
      return u;
    },
    setData(d, fit) {
      latest = d;
      const plot = u;
      if (!plot) return;
      plot.batch(() => {
        plot.setData(d, false);
        const x = keepX({ min: plot.scales.x?.min ?? null, max: plot.scales.x?.max ?? null }, d[0] as ArrayLike<number>, fit);
        if (x) writeX(plot, x.min, x.max);
      });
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
 * scale kind); `build` is read at that moment. A data change is pushed with `setData`, which keeps the x window.
 */
export function usePlot(hostRef: RefObject<HTMLElement>, build: () => PlotOptions, data: PlotData, shape: unknown, onFail?: (e: Error) => void): RefObject<Plot | null> {
  const plot = useRef<Plot | null>(null);
  const latest = useRef(data);
  latest.current = data;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const p = mountPlot(host, build(), latest.current, onFail);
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

/** Bumps on every theme switch (the html class changes): the kit needs no ThemeProvider, so it works under any app's. */
export function useThemeKey(): number {
  const [n, setN] = useState(0);
  useEffect(() => onThemeChange(() => setN((k) => k + 1)), []);
  return n;
}
