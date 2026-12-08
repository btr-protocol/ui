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
}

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
      rows.push({ id: s.id, label: s.label, color: s.color, text: legendReadout(v, fmtOf(s)), band, value: v, pane, hidden: hidden(s) });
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
