/**
 * The rules a pane's x window and scale data follow, kept out of the uPlot hooks so they test without a DOM.
 * Times are seconds (uPlot's x), windows in `Win` are ms (the tab's).
 */
import type { Range } from './uplot/interact';

/** Scale modes of the header picker: 0 linear, 1 log, 2 % change against the first visible value. */
export type ScaleMode = 0 | 1 | 2;

/** The user's view of x: touched once they zoom or pan (or a peer mirrors one), kept as `user` in seconds. */
export interface XView {
  touched: boolean;
  user: Range | null;
}

export const NO_VIEW: XView = { touched: false, user: null };

/**
 * Notes an x write. Only a write made after the plot is ready and not by us is the user's view: uPlot's
 * own init (autoscale to the data, before `ready`) must never count, or a rebuilt pane loses its window.
 */
export function noteXWrite(v: XView, ready: boolean, ours: boolean, user: Range): XView {
  return ready && !ours ? { touched: true, user } : v;
}

/** The x window a pane takes: the user's zoom once they have one, else the tab window, else the data extent. */
export function viewX(v: XView, win: { from: number; to: number } | null, xs: ArrayLike<number>): Range | null {
  if (v.touched && v.user) return v.user;
  if (win) return { min: win.from / 1000, max: win.to / 1000 };
  return xs.length > 1 ? { min: xs[0]!, max: xs[xs.length - 1]! } : null;
}

/**
 * Whether `next` is `prev` moved by the clock: the same span slid forward by less than a span, or the same start with
 * a later end (a start held at inception) once the clock has reached the old end. Such a move keeps the user's zoom and
 * y pin; any other is a new tab range. A held start whose end grows while the old end is still ahead of `now` is a span
 * change (a preset with a coarser grain ceils its end further out), not the end following the clock.
 */
export function slid(prev: { from: number; to: number } | null, next: { from: number; to: number } | null, now = Date.now()): boolean {
  if (!prev || !next) return prev === next;
  const span = prev.to - prev.from;
  if (next.from === prev.from) return next.to === prev.to || (next.to > prev.to && prev.to <= now);
  const d = next.from - prev.from;
  return next.to - next.from === span && d > 0 && d < span;
}

/**
 * The data a pane draws in `scale` over the visible window [min, max]: log turns values at or below zero into
 * gaps; % change turns each value into a fraction against its series' first visible value (the `pct`
 * formatter reads fractions). A series with no visible value, or a zero base, draws nothing.
 */
/**
 * The % base of each series over the visible window [min, max]: its first non-null value there (null: none).
 * Only the window's first visible point is read, so a pan that keeps the same base reuses the same rebased data.
 */
export function pctBases(data: readonly ArrayLike<number | null | undefined>[], min: number, max: number): (number | null)[] {
  const xs = data[0]!;
  let from = 0;
  let hi = xs.length;
  while (from < hi) {
    const mid = (from + hi) >> 1;
    if (xs[mid]! < min) from = mid + 1;
    else hi = mid;
  }
  return data.slice(1).map((ys) => {
    for (let j = from; j < xs.length && xs[j]! <= max; j++) {
      const v = ys[j];
      if (v != null) return v;
    }
    return null;
  });
}

/** One series as drawn in `scale`: log drops values at or below zero, % change rebases on `base`, linear keeps the value. */
export function presentColumn(ys: ArrayLike<number | null | undefined>, scale: ScaleMode, base: number | null): (number | null)[] {
  return Array.from({ length: ys.length }, (_, j) => {
    const v = ys[j];
    if (v == null) return null;
    if (scale === 1) return v > 0 ? v : null;
    if (scale === 2) return base ? v / base - 1 : null;
    return v;
  });
}

export function presentData(data: readonly ArrayLike<number | null | undefined>[], scale: ScaleMode, min: number, max: number): (number | null)[][] {
  const bases = scale === 2 ? pctBases(data, min, max) : data.slice(1).map(() => null);
  return [Array.from(data[0]!, (v) => v ?? null), ...data.slice(1).map((ys, i) => presentColumn(ys, scale, bases[i]!))];
}
