/** uPlot look of the kit: the TVLC charts' axes, fonts, UTC ticks and crosshair colours, read from the live CSS tokens. */
import type uPlot from 'uplot';
import { NUMERIC_FONT_FAMILY, tickMarkFormatter, timeLabel } from '../../lib/chart';
import { chartColors, type ThemeColors } from '../colors';

/** Price-axis width floor: fits "$450.00K" at 10px. */
export const AXIS_MIN_W = 44;
/** Time-axis height: one 10px label row. */
export const TIME_AXIS_H = 28;
/** 10px numeric mono, the chart caption size. `px` scales it (device px when drawing on the canvas). */
export const font = (px = 10): string => `${px}px ${NUMERIC_FONT_FAMILY}`;
/** Crosshair / rule dash pattern, CSS px. */
export const DASH = [4, 4];

let cache: ThemeColors | null = null;
/** Live theme colours, read once per theme (the cache drops on every theme switch). */
export const colors = (): ThemeColors => (cache ??= chartColors());

const subs = new Set<() => void>();
let observer: MutationObserver | null = null;
/** Calls `fn` after every theme switch, once the colour cache is dropped. Returns the unsubscribe. */
export function onThemeChange(fn: () => void): () => void {
  if (!observer && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => {
      cache = null;
      for (const f of subs) f();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** TVLC-style tick granularity of a UTC instant (seconds): 0 year, 1 month, 2 day, 3 clock. */
export function tickType(sec: number): 0 | 1 | 2 | 3 {
  const d = new Date(sec * 1000);
  if (d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0) return 3;
  if (d.getUTCDate() !== 1) return 2;
  return d.getUTCMonth() === 0 ? 0 : 1;
}

/** Time-axis label of a UTC tick (seconds): "2026", "Dec", "Dec 4" or "12:17". */
export const formatTick = (sec: number): string => tickMarkFormatter(sec, tickType(sec));

/** Crosshair time label (seconds): "Dec 4, 12:17". */
export const crosshairTime = (sec: number): string => timeLabel(sec);

let ctx: CanvasRenderingContext2D | null | undefined;
/** Rendered width of `text` in the axis font; a ~6px-per-glyph estimate where no canvas exists. */
export function measure(text: string): number {
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 6;
  ctx.font = font();
  return ctx.measureText(text).width;
}

/** uPlot's own grid: full-length hairlines in the faint grid token. */
export const GRID: uPlot.Axis.Grid = { show: true, stroke: () => colors().chartGrid, width: 1 };

/** Time axis (bottom). Hidden on every pane but the bottom one. */
export function timeAxis(show = true): uPlot.Axis {
  // A hidden time axis stays shown at zero size: uPlot draws an axis's grid only while the axis is shown.
  return {
    side: 2,
    size: show ? TIME_AXIS_H : 0,
    font: font(),
    stroke: () => colors().chartText,
    grid: GRID,
    ticks: { show, stroke: () => colors().chartBorder, width: 1, size: 4 },
    // The axis edge line: the time axis rule under the plot.
    border: { show, stroke: () => colors().chartBorder, width: 1 },
    values: (_u, splits) => splits.map((s) => (s == null || !show ? '' : formatTick(s))),
  };
}

/** The window of y values that scale `scale` draws, over every visible series, or null when none has a value. */
function extent(u: uPlot, scale: string): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < u.series.length; i++) {
    const s = u.series[i]!;
    if (!s.show || s.scale !== scale) continue;
    // size() also runs inside the constructor, before setData (u.data is still empty there).
    const col = u.data?.[i] as ArrayLike<number | null> | undefined;
    if (!col) continue;
    for (let j = 0; j < col.length; j++) {
      const v = col[j];
      if (v == null) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

interface Gutter {
  px: number;
  members: Set<() => void>;
}
const gutters = new Map<string, Gutter>();
const gutterOf = (key: string): Gutter => {
  let g = gutters.get(key);
  if (!g) gutters.set(key, (g = { px: 0, members: new Set() }));
  return g;
};

/** Re-lays out every member of `key` on the next tick, so each value axis takes the group gutter. */
function settle(key: string): void {
  setTimeout(() => {
    for (const relayout of gutters.get(key)?.members ?? []) relayout();
  }, 0);
}

/** Registers a plot of a linked group for relayout; returns the unsubscribe. */
export function joinGutter(key: string, relayout: () => void): () => void {
  const g = gutterOf(key);
  g.members.add(relayout);
  return () => {
    g.members.delete(relayout);
    if (g.members.size === 0 && gutters.get(key) === g) gutters.delete(key);
  };
}

/** The group's shared gutter (px): the widest member so far. Grows only, and settles the members when it grows. */
export function groupGutter(key: string, px: number): number {
  const g = gutterOf(key);
  if (px > g.px) {
    g.px = px;
    settle(key);
  }
  return g.px;
}

/** Drops a group's gutter on a window change; the members re-take the new widest on the next tick. */
export function resetGutter(key: string): void {
  const g = gutters.get(key);
  if (!g) return;
  g.px = 0;
  settle(key);
}

const linearSplits = (min: number, max: number, count: number): number[] => {
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let i = Math.ceil(min / step); i * step <= max; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
};

/**
 * Ticks of a log value axis over [min, max], at most ~`count`: 1-2-5 × 10^k inside the range, or the decades
 * alone (thinned) when those are too many. A span under a decade has no decade to snap to, so it takes linear
 * 1-2-5 steps. uPlot's own log splits start at the range edge, which leaves one label on a custom range.
 */
export function logSplits(min: number, max: number, count: number): number[] {
  if (!(min > 0) || !(max > min)) return [];
  if (max < min * 10) return linearSplits(min, max, count);
  const all: number[] = [];
  const decades: number[] = [];
  for (let k = Math.floor(Math.log10(min)); 10 ** k <= max; k++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * 10 ** k).toPrecision(12));
      if (v < min || v > max) continue;
      all.push(v);
      if (m === 1) decades.push(v);
    }
  }
  if (all.length <= count) return all;
  const every = Math.ceil(decades.length / Math.max(1, count));
  return decades.filter((_, i) => i % every === 0);
}

/** Data version of each plot: `bumpDataVersion` on every data push. Rebases (% view, x writes) never bump it. */
export const dataVersions = new WeakMap<uPlot, number>();
export function bumpDataVersion(u: uPlot): void {
  dataVersions.set(u, (dataVersions.get(u) ?? 0) + 1);
}

/**
 * Value axis. Its width comes from the formatted labels of the FULL data extent and is measured again only when
 * the data version bumps (a push, see `bumpDataVersion`): a range or % rebase never moves the gutter, so zoom
 * cannot feed back into the plot width. With `group`, the width is the group's widest (see `groupGutter`), so
 * linked panes and stacked charts share one plot x position. `log` lays the ticks on 1-2-5 steps (see
 * `logSplits`) and keeps them all (uPlot's log filter would drop the 2s and 5s).
 */
export function valueAxis(fmt: (v: number) => string, side: 1 | 3 = 1, scale = 'y', group?: string, log = false): uPlot.Axis {
  let seen = -1;
  let own = AXIS_MIN_W;
  return {
    scale,
    side,
    font: font(),
    stroke: () => colors().chartText,
    grid: GRID,
    ticks: { show: true, stroke: () => colors().chartBorder, width: 1, size: 4 },
    // The axis edge line: the y axis rule beside the plot.
    border: { show: true, stroke: () => colors().chartBorder, width: 1 },
    values: (_u, splits) => splits.map((v) => (v == null ? '' : fmt(v))),
    ...(log
      ? {
          splits: (u: uPlot, _axis: number, min: number, max: number) => logSplits(min, max, Math.max(2, Math.floor(u.over.clientHeight / 28))),
          filter: (_u: uPlot, splits: number[]) => splits,
        }
      : {}),
    size: (u) => {
      const v = dataVersions.get(u) ?? 0;
      if (v !== seen) {
        seen = v;
        const ext = extent(u, scale);
        const widest = ext ? Math.max(measure(fmt(ext[0])), measure(fmt(ext[1]))) : 0;
        own = Math.max(AXIS_MIN_W, Math.ceil(widest) + 12);
      }
      return group ? groupGutter(group, own) : own;
    },
  };
}

/**
 * Options shared by every kit plot: transparent, uPlot grid (axes), no native cursor lines (tags.ts draws them), no legend, no drag-zoom (interact.ts owns gestures).
 * Explicit padding (uPlot's auto padding adds 25px left only under a bottom axis, and 17px top/bottom by axis presence, which misaligned stacked panes).
 */
export function baseOptions(): Pick<uPlot.Options, 'legend' | 'cursor' | 'select' | 'padding'> {
  return {
    padding: [8, 0, 0, 0],
    legend: { show: false },
    select: { show: false, left: 0, top: 0, width: 0, height: 0 },
    // uPlot deep-merges cursor opts (assign, uPlot.esm.js:634-651), so only dblclick is overridden: its native
    // handler autoscales x per pane and pubSyncs (uPlot.esm.js:5957-5965); interact.ts owns the reset.
    cursor: { x: false, y: false, drag: { x: false, y: false, setScale: false }, bind: { dblclick: () => null } },
  };
}
