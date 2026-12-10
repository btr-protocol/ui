/**
 * The readout of a metrics chart: one reading per series at one bucket, in declaration (stack) order, panes top to bottom.
 * It is the only per-series figure source: the legend strip prints each row's `text`, the floating box prints its rows.
 * A pane whose stacked legs add up gets a `Total` row after its rows: the signed sum of all its legs, hidden ones included (a
 * diverging pane's net), a dash when any leg has no reading. Overlays and pinned aggregates are not legs.
 * A pane with a hidden leg also gets a `Selected` row after them: its visible legs summed.
 * Pure: no DOM, no uPlot.
 */
import { type HiddenTest, type MetricSeriesSpec, isStacked, latestActiveTime, legendReadout, ownValueAt, pointAt, rangeEdges, restingValue } from './metricChartMath';

export interface ReadoutRow {
  /** The series id, or `total:<pane>` for a pane's total row. */
  id: string;
  label: string;
  /** The series colour (absent on a total row). */
  color?: string;
  /** The figure as the legend prints it: the dash when there is no reading. */
  text: string;
  /** A range series' band (lower-upper) at a hovered bucket; absent otherwise. */
  band?: string;
  /** The reading (null: none). */
  value: number | null;
  pane: number;
  /** Hidden in the chart: the legend still prints it and the box skips it; a pane's Total still counts it, its Selected leaves it out. */
  hidden: boolean;
  total?: boolean;
  /** A pane's sum of its visible parts, shown while a series of the pane is hidden (`selected:<pane>`). */
  selected?: boolean;
  /** An aggregate or a zone (`MetricSeriesSpec.pinned`): the box always shows it, past the cap too. */
  pinned?: boolean;
}

/** A global row: a pinned aggregate or zone, a pane's Total, or its Selected sum. The box keeps these apart from the legs. */
export const isGlobal = (r: ReadoutRow): boolean => r.total === true || r.pinned === true || r.selected === true;

/**
 * How a box ranks its series when it truncates: `top` the largest reading (volume, fees, TVL); `worst` the lowest, the bad
 * extreme (coverage, uptime, markout, excess); `deviation` the largest absolute reading (inventory skew).
 */
export type ReadoutRank = 'top' | 'worst' | 'deviation';

/** The series a box shows past the cap; a box with at most this many plus one shows them all. */
export const READOUT_CAP = 5;

export interface Readout {
  /** The bucket read (ms): the hovered one, else the latest bucket any series observed (null: nothing to read). */
  time: number | null;
  /** True when no bucket is hovered: the figures are the resting ones. */
  rest: boolean;
  rows: ReadoutRow[];
}

export interface ReadoutInput {
  /** Every series of the chart, in declaration order (the stack order of each pane). */
  series: MetricSeriesSpec[];
  hidden: HiddenTest;
  /** The bucket under the pointer (ms); null at rest. */
  at: number | null;
  /** The formatter of one series' figure, in the chart's unit. */
  fmtOf: (s: MetricSeriesSpec) => (v: number) => string;
}

const finite = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null);

/** A range series' band at a bucket: lower to upper edge (the normalised edges, so an inverted point reads low-high). Absent when an edge has no reading. */
function bandOf(s: MetricSeriesSpec, t: number, fmt: (v: number) => string): string | undefined {
  const p = pointAt(s, t);
  if (!p) return undefined;
  const { hi: h, lo: l } = rangeEdges(p);
  const hi = finite(h);
  const lo = finite(l);
  return hi == null || lo == null ? undefined : `${legendReadout(lo, fmt)}-${legendReadout(hi, fmt)}`;
}

/** The signed sum of a list's readings: a dash (null) when any has none, never a partial sum. */
const sumOf = (list: readonly MetricSeriesSpec[], read: (s: MetricSeriesSpec) => number | null): number | null =>
  list.reduce<number | null>((sum, s) => {
    const v = read(s);
    return sum == null || v == null ? null : sum + v;
  }, 0);

export function readoutRows({ series, hidden, at, fmtOf }: ReadoutInput): Readout {
  const rest = at == null;
  // The bucket is the legend's (every drawn series), so the strip and the box agree on it.
  const time = rest ? latestActiveTime(series) : at;
  const read = (s: MetricSeriesSpec): number | null => finite(at == null ? restingValue(s, time) : ownValueAt(s, at));
  const rows: ReadoutRow[] = [];
  const panes = [...new Set(series.map((s) => s.pane ?? 0))].sort((a, b) => a - b);
  for (const pane of panes) {
    const inPane = series.filter((s) => (s.pane ?? 0) === pane);
    for (const s of inPane) {
      const v = read(s);
      const band = at != null && s.type === 'range' ? bandOf(s, at, fmtOf(s)) : undefined;
      rows.push({ id: s.id, label: s.label, color: s.color, text: legendReadout(v, fmtOf(s)), band, value: v, pane, hidden: hidden(s), pinned: s.pinned === true });
    }
    // The pane's legs: stacked, and neither an overlay nor a pinned aggregate. Total sums all of them, hidden ones included.
    const legs = inPane.filter((s) => isStacked(s) && s.overlay !== true && s.pinned !== true);
    const [head] = legs;
    if (head && legs.length >= 2) {
      const sum = sumOf(legs, read);
      rows.push({ id: `total:${pane}`, label: 'Total', text: legendReadout(sum, fmtOf(head)), value: sum, pane, hidden: false, total: true });
    }
    // Selected: the visible legs summed, shown only while a leg of the pane is hidden (a hidden zone or overlay does not count).
    const visible = legs.filter((s) => !hidden(s));
    const [first] = visible;
    if (first && legs.some((s) => hidden(s))) {
      const sum = sumOf(visible, read);
      rows.push({ id: `selected:${pane}`, label: 'Selected', text: legendReadout(sum, fmtOf(first)), value: sum, pane, hidden: false, selected: true });
    }
  }
  return { time, rest, rows };
}

/** The sort key of a reading under a rank: larger ranks first, and a missing reading ranks last. */
const keyOf = (rank: ReadoutRank, v: number | null): number =>
  v == null || !Number.isFinite(v) ? -Infinity : rank === 'top' ? v : rank === 'worst' ? -v : Math.abs(v);

export interface PickedRows {
  /** The rows the box prints, in declaration order. */
  rows: ReadoutRow[];
  /** Series left out past the cap (`+N more`). */
  more: number;
}

/**
 * The rows a box prints. Global rows (`isGlobal`) always stay. The other series all show while there are at most `cap + 1`
 * (one leg over the cap is not worth a `+1 more`); past that the `cap` best by `rank` show, and the focused series (hovered
 * or focused in the legend or a table) always do, taking the weakest slot. A single series left out is not worth a `+1 more`
 * either, so every row shows. Pure: no DOM.
 */
export function pickRows(rows: readonly ReadoutRow[], rank: ReadoutRank, focus: ReadonlySet<string>, cap = READOUT_CAP): PickedRows {
  const open = rows.filter((r) => !isGlobal(r));
  if (open.length <= cap + 1) return { rows: [...rows], more: 0 };
  const cmp = (a: ReadoutRow, b: ReadoutRow) => {
    const x = keyOf(rank, a.value);
    const y = keyOf(rank, b.value);
    return x === y ? 0 : x < y ? 1 : -1;
  };
  const top = [...open].sort(cmp).slice(0, cap);
  const must = open.filter((r) => focus.has(r.id));
  const keep = new Set([...must, ...top.filter((r) => !must.includes(r)).slice(0, Math.max(0, cap - must.length))]);
  if (open.length - keep.size === 1) return { rows: [...rows], more: 0 };
  return { rows: rows.filter((r) => isGlobal(r) || keep.has(r)), more: open.length - keep.size };
}

/** The legs a split box keeps: its worst three by rank (`Worst 3`). */
export const READOUT_LEG_CAP = 3;

export interface SplitRows {
  /** The leg rows (not global) through `pickRows` at `cap`: the left column. */
  legs: PickedRows;
  /** The global rows, in declaration order: the right column. */
  globals: ReadoutRow[];
}

/** `pickRows` for a two-column box: the legs (capped at `READOUT_LEG_CAP` by default) on the left, the global rows on the right. One pick, not a second rule. */
export function splitRows(rows: readonly ReadoutRow[], rank: ReadoutRank, focus: ReadonlySet<string>, cap = READOUT_LEG_CAP): SplitRows {
  return { legs: pickRows(rows.filter((r) => !isGlobal(r)), rank, focus, cap), globals: rows.filter(isGlobal) };
}
