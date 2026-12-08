/**
 * The readout of a metrics chart: the figures at one bucket, one row per visible series in declaration (stack) order,
 * panes top to bottom. A pane whose stacked series add up gets a total row after its rows. Pure: no DOM, no uPlot.
 */
import { type HiddenTest, type MetricSeriesSpec, isStacked, latestActiveTime, legendReadout, ownValueAt, restingValue } from './metricChartMath';

export interface ReadoutRow {
  /** The series id, or `total:<pane>` for a pane's total row. */
  id: string;
  label: string;
  /** The series colour (absent on a total row). */
  color?: string;
  /** The figure as printed; the dash when there is no reading. */
  text: string;
  /** The reading (null: none). */
  value: number | null;
  pane: number;
  total?: boolean;
}

export interface Readout {
  /** The bucket read (ms): the hovered one, else the latest bucket any visible series observed (null: nothing to read). */
  time: number | null;
  /** True when no bucket is hovered: the figures are the resting ones. */
  rest: boolean;
  rows: ReadoutRow[];
}

export interface ReadoutInput {
  /** Every series of the chart, in declaration order (the stack order of each pane). */
  series: readonly MetricSeriesSpec[];
  /** Hidden series are out of scope: no row, no total share. */
  hidden: HiddenTest;
  /** The bucket under the pointer (ms); null at rest. */
  at: number | null;
  /** The formatter of one series' figure, in the chart's unit. */
  fmtOf: (s: MetricSeriesSpec) => (v: number) => string;
}

const finite = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null);

/** A range series reads as its band: lower to upper edge, the upper edge is its value. */
function rangeText(s: MetricSeriesSpec, t: number, fmt: (v: number) => string): { text: string; value: number | null } {
  const p = s.points.find((x) => Math.floor(x.t / 1000) === Math.floor(t / 1000));
  const hi = finite(p?.v);
  const lo = finite(p?.lo);
  if (hi == null || lo == null) return { text: legendReadout(hi, fmt), value: hi };
  return { text: `${legendReadout(lo, fmt)}-${legendReadout(hi, fmt)}`, value: hi };
}

/** The rows and totals of one readout. A series with no point at the bucket keeps its row, with the dash. */
export function readoutRows({ series, hidden, at, fmtOf }: ReadoutInput): Readout {
  const shown = series.filter((s) => !hidden(s));
  const rest = at == null;
  const time = rest ? latestActiveTime(shown) : at;
  if (time == null) return { time: null, rest, rows: [] };
  const read = (s: MetricSeriesSpec): number | null => finite(rest ? restingValue(s, time) : ownValueAt(s, time));
  const rows: ReadoutRow[] = [];
  const panes = [...new Set(shown.map((s) => s.pane ?? 0))].sort((a, b) => a - b);
  for (const pane of panes) {
    const inPane = shown.filter((s) => (s.pane ?? 0) === pane);
    for (const s of inPane) {
      const fmt = fmtOf(s);
      const v = read(s);
      const figure = s.type === 'range' ? rangeText(s, time, fmt) : { text: legendReadout(v, fmt), value: v };
      rows.push({ id: s.id, label: s.label, color: s.color, text: figure.text, value: figure.value, pane });
    }
    // Stacked parts add up to the pane's figure; an overlay (an aggregate drawn over its legs) is not one of them.
    const parts = inPane.filter((s) => isStacked(s) && s.overlay !== true);
    if (parts.length < 2) continue;
    const vals = parts.map(read).filter((v): v is number => v != null);
    const sum = vals.length === 0 ? null : vals.reduce((a, b) => a + b, 0);
    rows.push({ id: `total:${pane}`, label: 'Total', text: legendReadout(sum, fmtOf(parts[0]!)), value: sum, pane, total: true });
  }
  return { time, rest, rows };
}
