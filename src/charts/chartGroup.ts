/**
 * Linked chart group: ONE time index for every chart sharing a group id.
 *
 * The grid is the group WINDOW, not the data: buckets of one grain, on the epoch lattice, from the
 * bucket holding `from` (a partial first bucket included: the back answers a window's first bucket
 * from before `from`) to the last bucket starting by `to`. Every member pads its series with whitespace
 * on that grid (`padToGrid`), so all members hold the same bars at the same logical indices: the x
 * domain is the window on every chart, tick positions and bar widths match, and a series whose data
 * starts later simply leaves empty space on the left instead of stretching its axis. Range sync
 * needs no per-chart time conversion.
 *
 * A member that passes no window (a chart with no known query window) falls back to the union of
 * the members' bucket times, which keeps the old behaviour for those callers.
 */
import { type TimeExtent, secToLogical, timeGrid } from './metricChartMath';

type Datum = { time: unknown; value?: number };

/** The group's ONE window: [from, to] in ms, split into buckets of `barMs` (chosen once from the
 *  timeframe). */
export interface GroupWindow {
  from: number;
  to: number;
  barMs: number;
}

export interface GroupMember {
  /** The group grid changed. Optional: a member whose data is re-pushed by its own owner (the
   *  usual case: a new answer lands with its window) passes none, so an old series is never
   *  padded onto a grid it was not answered on. */
  regrid?: () => void;
}

interface Group {
  times: Map<GroupMember, number[]>;
  window: GroupWindow | null;
  grid: TimeExtent | null;
  key: string;
  /** Last range set by a gesture, in seconds; null = follow the tail. */
  user: { from: number; to: number } | null;
}

const groups = new Map<string, Group>();

function group(id: string): Group {
  let g = groups.get(id);
  if (!g) {
    g = { times: new Map(), window: null, grid: null, key: '', user: null };
    groups.set(id, g);
  }
  return g;
}

/**
 * The buckets of a group window: `barMs` wide, aligned to the epoch lattice (the same times the
 * back returns), from the bucket holding `from` (floor, so a partial first bucket is kept) to the
 * last bucket starting at/before `to`. Independent of any series' extent,
 * so two series with different data windows get the identical domain, ticks and bar width.
 */
export function windowGrid(w: GroupWindow): TimeExtent | null {
  const barSec = Math.floor(w.barMs / 1000);
  if (!Number.isFinite(barSec) || barSec <= 0) return null;
  if (!Number.isFinite(w.from) || !Number.isFinite(w.to) || w.to < w.from) return null;
  const first = Math.floor(w.from / 1000 / barSec) * barSec;
  const last = Math.floor(w.to / 1000 / barSec) * barSec;
  if (last < first) return null;
  const times: number[] = [];
  for (let t = first; t <= last; t += barSec) times.push(t);
  return { times, barSec };
}

function rebuild(g: Group, from: GroupMember | null): void {
  const grid = g.window
    ? windowGrid(g.window)
    : timeGrid([...g.times.values()].flat().map((s) => s * 1000));
  const key = grid ? `${grid.times.length}:${grid.times[0]}:${grid.times.at(-1)}:${grid.barSec}` : '';
  if (key === g.key) return;
  g.grid = grid;
  g.key = key;
  for (const m of g.times.keys()) if (m !== from) m.regrid?.();
}

/** Join a group. Returns the member's handle; `leave` drops its times from the union. */
export function joinChartGroup(id: string, member: GroupMember) {
  const g = group(id);
  g.times.set(member, []);
  return {
    /** Report this member's bucket times (ms) and, when known, the group window; returns the group
     *  grid to draw on. The window wins: the grid never follows a single member's data extent. */
    report(timesMs: readonly number[], window?: GroupWindow): TimeExtent | null {
      g.times.set(member, timesMs.map((t) => Math.floor(t / 1000)));
      if (window) g.window = window;
      rebuild(g, member);
      return g.grid;
    },
    grid: () => g.grid,
    leave() {
      g.times.delete(member);
      if (g.times.size === 0) groups.delete(id);
      else rebuild(g, member);
    },
  };
}

/** The group's gesture range (seconds), shared so a late-loading member adopts it. */
export function groupUserRange(id: string) {
  return groups.get(id)?.user ?? null;
}
export function setGroupUserRange(id: string, r: { from: number; to: number } | null): void {
  group(id).user = r;
}

/**
 * Put a series on the group grid: one datum per grid bucket, whitespace `{time}` where it has none,
 * so every member holds exactly the grid's bar count. The grid IS the axis domain, so a datum
 * outside it (or off its lattice) is not drawn: it would lengthen the series and give that chart a
 * different x domain from its siblings.
 * `T` must admit whitespace (`{ time }` with no value), as every TVLC series datum does.
 */
export function padToGrid<T extends Datum>(data: readonly T[], grid: TimeExtent | null): T[] {
  if (!grid) return [...data];
  const byTime = new Map<unknown, T>();
  for (const d of data) byTime.set(d.time, d);
  return grid.times.map((t) => byTime.get(t) ?? ({ time: t } as T));
}

/** Logical window of the last `spanSec` of the grid, its last bar at the right edge (half a bar of air). */
export function tailWindow(g: TimeExtent, spanSec: number): { from: number; to: number } {
  const last = g.times.length - 1;
  return { from: secToLogical(g.times[last]! - spanSec, g), to: last + 0.5 };
}
