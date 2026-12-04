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
 * The data a pane draws in `scale` over the visible window [min, max]: log turns values at or below zero into
 * gaps; % change turns each value into a fraction against its series' first visible value (the `pct`
 * formatter reads fractions). A series with no visible value, or a zero base, draws nothing.
 */
export function presentData(data: readonly ArrayLike<number | null | undefined>[], scale: ScaleMode, min: number, max: number): (number | null)[][] {
  const xs = data[0]!;
  const out: (number | null)[][] = [Array.from(xs)];
  for (let i = 1; i < data.length; i++) {
    const ys = data[i]!;
    let base: number | null = null;
    if (scale === 2) {
      for (let j = 0; j < xs.length && base == null; j++) {
        const v = ys[j];
        if (v != null && xs[j]! >= min && xs[j]! <= max) base = v;
      }
    }
    out.push(
      Array.from({ length: ys.length }, (_, j) => {
        const v = ys[j];
        if (v == null) return null;
        if (scale === 1) return v > 0 ? v : null;
        if (scale === 2) return base ? v / base - 1 : null;
        return v;
      }),
    );
  }
  return out;
}
