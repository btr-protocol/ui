/**
 * Linked charts: cursor sync and x-window mirroring for every plot that shares a key.
 *
 * Cursor sync rides uPlot's own pub/sub (matched by x value; each subscriber snaps to its nearest bar).
 * Range sync is ours: a user range from one member is written to the others inside `quiet`, so
 * their own gate never emits and the group settles in one step.
 */
import uPlot from 'uplot';
import { quiet } from './interact';

/** Cursor-sync options for `cursor.sync` of every plot in the group `key`. Series focus stays local. */
export function cursorSync(key: string): uPlot.Cursor.Sync {
  return { key, scales: ['x', null], setSeries: false };
}

/**
 * Writes the user's x window `[min, max]` (seconds) to every other plot of `key`. Peers are written
 * quietly: their `onUserRange` never fires for a mirrored write, so the mirror cannot echo.
 */
export function mirrorRange(key: string, src: uPlot, min: number, max: number): void {
  quiet(() => {
    for (const p of uPlot.sync(key).plots) if (p !== src) p.setScale('x', { min, max });
  });
}
