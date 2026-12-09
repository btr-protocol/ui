/**
 * The readout of a metrics chart: one reading per series at one bucket, in declaration (stack) order, panes top to bottom.
 * It is the only per-series figure source: the legend strip prints each row's `text`, the floating box prints its rows.
 * A pane whose stacked parts add up gets a `Total` row after its rows: the signed sum (a diverging pane's net), a dash
 * when any part has no reading. Overlays and hidden parts are not parts. Pure: no DOM, no uPlot.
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
  /** Hidden in the chart: the legend still prints it, the box skips it, and it is out of its pane's total. */
  hidden: boolean;
  total?: boolean;
  /** An aggregate or a zone (`MetricSeriesSpec.pinned`): the box always shows it, past the cap too. */
  pinned?: boolean;
}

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
    const parts = inPane.filter((s) => isStacked(s) && s.overlay !== true && !hidden(s));
    const [head] = parts;
    if (!head || parts.length < 2) continue;
    let sum: number | null = 0;
    for (const s of parts) {
      const v = read(s);
      sum = sum == null || v == null ? null : sum + v;
    }
    rows.push({ id: `total:${pane}`, label: 'Total', text: legendReadout(sum, fmtOf(head)), value: sum, pane, hidden: false, total: true });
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
 * The rows a box prints. Totals and pinned rows always stay. The other series all show while there are at most `cap + 1`
 * (one leg over the cap is not worth a `+1 more`); past that the `cap` best by `rank` show, and the focused series (hovered
 * or focused in the legend or a table) always do, taking the weakest slot. A single series left out is not worth a `+1 more`
 * either, so every row shows. Pure: no DOM.
 */
export function pickRows(rows: readonly ReadoutRow[], rank: ReadoutRank, focus: ReadonlySet<string>, cap = READOUT_CAP): PickedRows {
  const open = rows.filter((r) => !r.total && !r.pinned);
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
  return { rows: rows.filter((r) => r.total || r.pinned || keep.has(r)), more: open.length - keep.size };
}
