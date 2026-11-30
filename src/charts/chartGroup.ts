/**
 * Linked chart group: ONE time index for every chart sharing a group id.
 *
 * Each member reports its own bucket times; the group's grid is their union. Every member pads its
 * series with whitespace on that grid (`padToGrid`), so all members hold the same bars at the same
 * logical indices: a logical range means the same window on every chart, bar widths match, and
 * range sync needs no per-chart time conversion.
 */
import { type TimeExtent, secToLogical, timeGrid } from './metricChartMath';

type Datum = { time: unknown; value?: number };

export interface GroupMember {
  /** The group grid changed: re-push data on it. */
  regrid: () => void;
}

interface Group {
  times: Map<GroupMember, number[]>;
  grid: TimeExtent | null;
  key: string;
  /** Last range set by a gesture, in seconds; null = follow the tail. */
  user: { from: number; to: number } | null;
}

const groups = new Map<string, Group>();

function group(id: string): Group {
  let g = groups.get(id);
  if (!g) {
    g = { times: new Map(), grid: null, key: '', user: null };
    groups.set(id, g);
  }
  return g;
}

function rebuild(g: Group, from: GroupMember | null): void {
  const grid = timeGrid([...g.times.values()].flat().map((s) => s * 1000));
  const key = grid ? `${grid.times.length}:${grid.times[0]}:${grid.times.at(-1)}:${grid.barSec}` : '';
  if (key === g.key) return;
  g.grid = grid;
  g.key = key;
  for (const m of g.times.keys()) if (m !== from) m.regrid();
}

/** Join a group. Returns the member's handle; `leave` drops its times from the union. */
export function joinChartGroup(id: string, member: GroupMember) {
  const g = group(id);
  g.times.set(member, []);
  return {
    /** Report this member's bucket times (ms); returns the group grid to draw on. */
    report(timesMs: readonly number[]): TimeExtent | null {
      g.times.set(member, timesMs.map((t) => Math.floor(t / 1000)));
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

/** Whitespace `{time}` on every grid time a series has no point at: equal bar counts per member. */
/** `T` must admit whitespace (`{ time }` with no value), as every TVLC series datum does. */
export function padToGrid<T extends Datum>(data: readonly T[], grid: TimeExtent | null): T[] {
  if (!grid) return [...data];
  const out: T[] = [];
  let i = 0;
  for (const t of grid.times) {
    while (i < data.length && (data[i]!.time as number) < t) out.push(data[i++]!);
    if (i < data.length && data[i]!.time === t) out.push(data[i++]!);
    else out.push({ time: t } as T);
  }
  while (i < data.length) out.push(data[i++]!);
  return out;
}

/** Logical window of the last `spanSec` of the grid, its last bar at the right edge (half a bar of air). */
export function tailWindow(g: TimeExtent, spanSec: number): { from: number; to: number } {
  const last = g.times.length - 1;
  return { from: secToLogical(g.times[last]! - spanSec, g), to: last + 0.5 };
}
