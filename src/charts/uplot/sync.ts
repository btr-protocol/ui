/**
 * Linked charts: cursor sync and x-window mirroring for every plot that shares a key.
 *
 * Cursor sync rides uPlot's own pub/sub (matched by x value; each subscriber snaps to its nearest bar).
 * Range sync is ours: a user range from one member is written to the others through `writeX`, once per
 * frame for the whole group. Peers never emit (only gestures do), and their own range fns re-fit their value axes.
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

/** The pending tasks of each group and its one frame. */
const frames = new Map<string, { id: number; tasks: Set<() => void> }>();
/** Tasks that threw once: reported a single time, not every frame. */
const reported = new WeakSet<() => void>();

/**
 * Runs `task` in the next frame of group `key`: one requestAnimationFrame per group, whatever the number of plots
 * or events in it. A task queued twice in a frame runs once; a task queued while the frame flushes runs in the
 * same flush. A throwing task (a consumer callback) is reported once and never stops the others nor the group's
 * later frames.
 */
export function groupFrame(key: string, task: () => void): void {
  let f = frames.get(key);
  if (!f) {
    const entry = { id: 0, tasks: new Set<() => void>() };
    entry.id = requestAnimationFrame(() => {
      try {
        for (const t of entry.tasks) {
          entry.tasks.delete(t);
          try {
            t();
          } catch (err) {
            if (!reported.has(t)) {
              reported.add(t);
              console.error('groupFrame task failed', err);
            }
          }
        }
      } finally {
        if (frames.get(key) === entry) frames.delete(key);
      }
    });
    frames.set(key, (f = entry));
  }
  f.tasks.add(task);
}

/** Drops a queued task of group `key` (an unmounting chart). */
export function cancelGroupTask(key: string, task: () => void): void {
  frames.get(key)?.tasks.delete(task);
}

/** The window each group mirrors at its next frame: the latest user range wins. */
const mirrors = new Map<string, { src: uPlot; min: number; max: number }>();

/**
 * Writes the user's x window `[min, max]` (seconds) to every other plot of `key`, never back to `src`. Batched: every
 * range of one frame collapses into one write per peer at the group's frame.
 */
export function mirrorRange(key: string, src: uPlot, min: number, max: number): void {
  const had = mirrors.has(key);
  mirrors.set(key, { src, min, max });
  if (!had) groupFrame(key, () => flushMirror(key));
}

function flushMirror(key: string): void {
  const m = mirrors.get(key);
  mirrors.delete(key);
  if (m) for (const p of peersOf(key, m.src)) writeXIfChanged(p, m.min, m.max);
}

/** Drops a mirror still waiting for its frame (a double-click reset wins over the zoom it follows). */
export function dropMirror(key: string): void {
  mirrors.delete(key);
}
