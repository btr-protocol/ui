/**
 * Linked charts: cursor sync and x-window mirroring for every plot that shares a key.
 *
 * Cursor sync rides uPlot's own pub/sub (matched by x value; each subscriber snaps to its nearest bar).
 * Range sync is ours: a user range from one member is written to the others through `writeX`. Peers
 * never emit (only gestures do), and their own range fns re-fit their value axes.
 */
import type uPlot from 'uplot';
import { uplotLib } from './lib';
import { writeXIfChanged } from './interact';

/** Cursor-sync options for `cursor.sync` of every plot in the group `key`. Series focus stays local. */
export function cursorSync(key: string): uPlot.Cursor.Sync {
  return { key, scales: ['x', null], setSeries: false };
}

/** The other plots of group `key`: every member but `src`. */
export function peersOf(key: string, src: uPlot): uPlot[] {
  return (uplotLib()?.sync(key).plots ?? []).filter((p) => p !== src);
}

/** Writes the user's x window `[min, max]` (seconds) to every other plot of `key`, never back to `src`. */
export function mirrorRange(key: string, src: uPlot, min: number, max: number): void {
  for (const p of peersOf(key, src)) writeXIfChanged(p, min, max);
}
