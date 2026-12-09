/**
 * Pure math of the metric charts: value formats and axis decimals, the series and pane spec, the
 * stack and paint order, the readouts, the autoscale rule and the aligned table uPlot draws.
 * No DOM and no chart library: MetricChart.tsx is the only React consumer.
 */
import { fmtApr, fmtRatio } from '../lib/metricFormat';
import { formatCompact, formatCurrencyCompact } from '../lib/format';
import { DASH } from '../lib/metricPhase';

export type MetricSeriesType = 'area' | 'line' | 'histogram' | 'range';
export type MetricValueFormat = 'usd' | 'pct' | 'yield' | 'count' | 'bps' | 'compact' | 'multiple';

export interface MetricPoint {
  t: number;
  /** A `range` series: the UPPER bound. Any other type: the value. */
  v: number | null;
  /** A `range` series only: the LOWER bound (`v` is the upper). The band fills between the two. */
  lo?: number | null;
  /** A part of this bucket was skipped or unmeasured: `v` understates (or is a gap), never a 0. */
  partial?: boolean;
}

export interface MetricSeriesSpec {
  id: string;
  /** Stable key of the linked side-table row/category. Defaults to id. */
  rowKey?: string;
  label: string;
  /** One short line on the legend entry (its tooltip): what the series does not show. */
  tip?: string;
  /** `range`: `points` carry `lo`, and the series fills between each point's `lo` and `v` (its edges draw as thin lines). */
  type: MetricSeriesType;
  color: string;
  /** Pane index. Panes stack top to bottom and share the time scale. */
  pane?: number;
  points: MetricPoint[];
  /** Stack this series on top of the previous one in the same pane. */
  stack?: boolean;
  /** Fill/stroke alpha. Drops a series to a supporting role without giving it a second colour. */
  opacity?: number;
  /** Vertical scale. 'right'/'left' are the pane's visible axes; 'hidden' puts the series on its own
   *  overlay scale that is never drawn and never shared with any other series, unless both name the
   *  same `scaleKey` (deposits and withdrawals: one axis, comparable heights). */
  scale?: 'right' | 'left' | 'hidden';
  scaleKey?: string;
  /** Symmetric around 0 on its own scale (autoscale and margins). The pane-wide `zeroCentred` applies to every scale. */
  zeroCentred?: boolean;
  /** A filled series (area, bars) opens its axis at zero. `false` opts out where the reading is a small gap
   *  between two large levels (TVL vs flow-implied TVL). */
  zeroBase?: boolean;
  /** Dashed line (a reference or aggregate). */
  dashed?: boolean;
  /** No own y-axis: muted min/max in the legend instead of a second scale. */
  extent?: boolean;
  /** Legend/extent format; defaults to the pane's. */
  format?: MetricValueFormat;
  /** The legend's reading at rest, from the back's window summary: the SAME figure the KPI tiles and tables
   *  print. Absent = the pane's latest active bucket. */
  resting?: number | null;
  /** Histogram only: a bar below zero takes this colour, so a net reads as ONE signed series. */
  negColor?: string;
  /** Drawn over a stack (solid, after its bands) without being part of it, e.g. the stack's net. */
  overlay?: boolean;
  /** Painted first, behind every other series of its pane (a count behind a volume area). */
  back?: boolean;
  /** `false`: never picked by the pointer (a decorative zone or band drawn behind the data), so a hover inside it
   *  reaches the series beneath and never emphasises a series with no table row. Default true. */
  pick?: boolean;
  /** An aggregate or a zone (a total, a toll band): its readout row is never truncated past the cap. */
  pinned?: boolean;
  /** Last-value tag on the axis. Default on; off for bars whose tags would clutter. */
  tag?: boolean;
  /** Extra hover text for a bucket (ms): the figures behind the plotted value. */
  detail?: (tMs: number) => string | null;
}

export interface MetricPaneSpec {
  /** Vertical weight relative to the other panes. */
  stretch?: number;
  /** Top headroom above the autoscaled range, as a fraction of the pane (default 0.12). */
  topInset?: number;
  format?: MetricValueFormat;
  /** Format for the left scale, when the pane carries two. */
  leftFormat?: MetricValueFormat;
  /** Logarithmic right scale (equity curves). Needs values > 0. */
  log?: boolean;
  /** Widest the right scale may open, as [min, max]. One outlier then cannot own the axis; points outside are
   *  drawn clipped, never dropped. */
  bounds?: [number, number];
  /** Every scale of the pane autoscales symmetric around 0 with the same margins. */
  zeroCentred?: boolean;
}

/** Scale margins of a zero-centred scale: equal top and bottom, so the mid-line IS zero. */
export const ZERO_MARGINS = { top: 0.1, bottom: 0.1 } as const;

/** The one price scale a series draws on (`pane` + side + `scaleKey`), as a map key. */
export function scaleKeyOf(spec: Pick<MetricSeriesSpec, 'pane' | 'scale' | 'scaleKey'>): string {
  return `${spec.pane ?? 0}:${spec.scale ?? 'right'}:${spec.scaleKey ?? ''}`;
}

/** The uPlot scale key of a series: the right axis, the never-drawn left scale, or a hidden overlay. */
export function plotScale(spec: Pick<MetricSeriesSpec, 'scale' | 'scaleKey' | 'id'>): string {
  if (spec.scale === 'hidden') return `h:${spec.scaleKey ?? spec.id}`;
  return spec.scale === 'left' ? 'l' : 'y';
}

/** Which series owns the last-value tag of each shared scale. An aggregate drawn OVER its legs
 *  (`overlay: true`) is the scale's reading; the legs keep their legend readout, never a second tag.
 *  Returns scale key -> owning series id. */
export function overlayTagOwners(series: readonly MetricSeriesSpec[]): Map<string, string> {
  const owners = new Map<string, string>();
  for (const s of series) {
    if (s.overlay !== true || s.type !== 'line') continue;
    if (s.scale === 'hidden' || s.tag === false) continue;
    const key = scaleKeyOf(s);
    if (!owners.has(key)) owners.set(key, s.id);
  }
  return owners;
}

/** The symmetric range around 0 that holds [lo, hi]; a flat-zero range stays a unit band. */
export function zeroCentre(lo: number, hi: number): [number, number] {
  const m = Math.max(Math.abs(lo), Math.abs(hi));
  return m > 0 && Number.isFinite(m) ? [-m, m] : [-1, 1];
}

/** Basis points, always two decimals: '4.00bps', '0.25bps' (no space: the unit costs the axis fewer pixels). */
export const fmtBps = (v: number) =>
  Number.isFinite(v) ? `${Number(v.toFixed(2)).toFixed(2)}bps` : DASH;
/** `fmtBps` with the decimals an axis span asks for (more than its 2dp only where the span needs them). */
const fmtBpsAt = (v: number, decimals: number) =>
  !Number.isFinite(v) || decimals <= 2
    ? fmtBps(v)
    : `${fixedDp(v, decimals)}bps`;

/** Legend / readout trim: drops the surplus span digits but keeps the ladder's 2dp, so a flat
 *  reading prints "1.00" and not "1.0000" (`trimZeros` would print "1"). */
export const legendTrim = (s: string): string => s.replace(/(\.\d\d\d*?)0+(?=\D*$)/, '$1');

/** One legend / crosshair reading. Only a reading whose decimals the axis span chose (it differs from
 *  the span-less ladder) loses its surplus zeros; a ladder reading keeps them ("0.450%" stays). */
export function legendText(format: MetricValueFormat, span: number | undefined, v: number): string {
  const spanned = formatter(format, span)(v);
  return spanned === formatter(format)(v) ? spanned : legendTrim(spanned);
}

/** A tick that is float noise around zero (a stacked pane's baseline lands on 1e-16) reads 0, not
 *  "0.0₁₄694%". */
const snap0 = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);

/** Axis / last-value labels drop trailing zeros: "$800.00K" -> "$800K", "$1.20M" -> "$1.2M", "$0.00" -> "$0". The legend keeps the fixed ladder. */
export const trimZeros = (s: string): string =>
  s.replace(/(\.\d*?)0+(?=\D*$)/, '$1').replace(/\.(?=\D*$)/, '');

/** Decimals that tell two axis ticks apart when the scale spans `span`. uPlot picks
 *  its own tick step from the pixel height (one label every ~30px, so never more than ~50 ticks on
 *  a pane), and its formatter callback gets the value alone: the step is not available. The
 *  decimals are read from a 1/50th of the span instead, one digit finer than any tick the library
 *  draws, so no two ticks print the same label ("1.01 1.01 1.01 1 1 1 0.99" on a base-1 index that
 *  moves 2%). `trimZeros` drops the surplus digits on the ticks that do not need them. */
export function axisDecimals(span: number): number {
  if (!Number.isFinite(span) || span <= 0) return 0;
  return Math.min(8, Math.max(0, Math.ceil(-Math.log10(span / 50) - 1e-9)));
}

/** A price a ladder already printed (`base`, e.g. the SDK `formatPrice`) with the decimals the axis
 *  `span` needs when the ladder has fewer: a stable pair at 1.0000 prints 1.00002, 1.00004 instead
 *  of one label at every tick. Digits past the ladder's own decimals lose their trailing zeros; a
 *  ladder that already tells the ticks apart (or has no plain decimals) is returned as is. */
export function atSpan(base: string, v: number, span: number | undefined): string {
  if (span == null || !Number.isFinite(v) || !/^-?[\d,]+(\.\d+)?$/.test(base)) return base;
  const dp = axisDecimals(span);
  const own = base.split('.')[1]?.length ?? 0;
  if (dp <= own) return base;
  const full = fixedDp(v, dp);
  const keep = full.length - (dp - own);
  let end = full.length;
  while (end > keep && full[end - 1] === '0') end--;
  return full.slice(0, end);
}

/** Value formatter of one metric format. `span` = the height of the axis the value sits on (max -
 *  min of the autoscaled range): a format whose default decimals are too coarse for that span
 *  prints more, never fewer (`axisDecimals`). Without it the format's fixed ladder applies. */
export function formatter(format: MetricValueFormat, span?: number): (v: number) => string {
  const f = formatRaw(format, span ?? 0);
  return (v) => f(snap0(v));
}

/** K/M/B/T divisor a value is printed in, and its suffix. */
const compactUnit = (a: number): [number, string] =>
  a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];

/** One Intl.NumberFormat per decimal count: en-US text of `x` at exactly `dp` decimals, without a per-value constructor. */
const fixedFormats = new Map<number, Intl.NumberFormat>();
export function fixedDp(x: number, dp: number): string {
  let f = fixedFormats.get(dp);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    fixedFormats.set(dp, f);
  }
  return f.format(x);
}

/** The compact ladder of one value, with the decimals the axis span asks for. The span is read in
 *  the value's own K/M/B unit (a $20 span on $5,000 is 0.02K), so a tick on a thin axis is never
 *  the same label as its neighbour at any magnitude. Within the ladder's 2dp it is the ladder. */
function compactAt(v: number, span: number, usd: boolean): string {
  // A non-finite reading prints as the ladder does for it ("$0" / "0"), never "NaN".
  if (!Number.isFinite(v)) return usd ? formatCurrencyCompact(v) : formatCompact(v);
  const [d, unit] = compactUnit(Math.abs(v));
  const dp = axisDecimals(span / d);
  if (dp <= 2) return usd ? formatCurrencyCompact(v) : formatCompact(v);
  // Digits past the ladder's own 2dp lose their trailing zeros: "$400.00" stays, "$400.0001" shows.
  const body = fixedDp(Math.abs(v) / d, dp).replace(/(\.\d{2}\d*?)0+$/, '$1');
  return `${v < 0 ? '-' : ''}${usd ? '$' : ''}${body}${unit}`;
}

/** `span`: the axis height; its `axisDecimals` is the floor the value's decimals must meet (0 = the
 *  format's own ladder). Only the formats whose ladder is a fixed decimal count respond to it (a
 *  plain number, a percent, the compact $ and plain ladders); a count and the significant-figure
 *  yield already read distinctly or are whole things. */
function formatRaw(format: MetricValueFormat, span = 0): (v: number) => string {
  const decimals = axisDecimals(span);
  // Same compact $ ladder as AssetBars / StatTile (`usd()`): 2 fraction digits ($280.00K); a span
  // too thin for 2dp prints more, trimmed of trailing zeros past the 2nd ($400.0001, never $400.0100).
  if (format === 'usd') return (v) => compactAt(v, span, true);
  // Same ratio formatter the metric tiles use; a chart axis and the tile above it
  // disagreeing about decimals is how "3.68%" ended up next to "3.7%". A span too thin for its
  // three significant figures (a 0.02% band around zero) prints the decimals the span needs.
  if (format === 'pct')
    return (v) => {
      // Fixed decimals only where they beat the three significant figures of this value
      // (50.001% vs 50.002% on a thin band); elsewhere the shared sig-fig law stands.
      const x = v * 100;
      if (!Number.isFinite(x)) return fmtRatio(v);
      const sig = x === 0 ? 2 : Math.max(0, 2 - Math.floor(Math.log10(Math.abs(x))));
      return decimals - 2 > sig ? `${fixedDp(x, decimals - 2)}%` : fmtRatio(v);
    };
  // 'yield' is NOT 'pct': a coverage ratio wants a fixed 2dp, a yield wants significant figures,
  // and an APR axis reading "3.7%" under a table cell reading "3.68%" is the same disagreement
  // one line up, one level of precision out. A span too thin for those three figures (3.66-3.70%)
  // prints the percent decimals it needs, the same rule as 'pct'.
  if (format === 'yield')
    return (v) => {
      const x = v * 100;
      if (!Number.isFinite(x)) return fmtApr(v);
      const sig = x === 0 ? 2 : Math.max(0, 2 - Math.floor(Math.log10(Math.abs(x))));
      return decimals - 2 > sig ? `${fixedDp(x, decimals - 2)}%` : fmtApr(v);
    };
  if (format === 'bps') return (v) => fmtBpsAt(v, decimals);
  // An index rebased to 1 (equity multiple): '2.5x'.
  if (format === 'multiple') return (v) => (Number.isFinite(v) ? `${trimZeros(v.toFixed(Math.abs(v) < 10 ? 2 : 1))}x` : formatCompact(v));
  // Counts are whole things - IPs, wallets, sessions. The compact ladder's 2dp is right for
  // magnitudes ("1.23M") but renders 5 as "5.00", and an axis tick reading "2.50 unique IPs"
  // is not a quantity that exists. Round, and drop decimals below the compact threshold.
  if (format === 'count')
    return (v) => (Math.abs(v) < 1000 ? String(Math.round(v)) : formatCompact(Math.round(v)));
  // A plain number (a base-1 index, a ratio): the compact ladder's 2dp, unless the axis span asks
  // for more at this value's magnitude.
  return (v) => compactAt(v, span, false);
}

/** #rrggbb + alpha ⇒ rgba(). uPlot takes no CSS variable. */
export function alpha(color: string, a: number): string {
  const hex = color.trim();
  if (!hex.startsWith('#') || hex.length < 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Blend two `#rrggbb` colours, `t` = share of `b`: a colour fades toward the background without going translucent. */
export function mix(a: string, b: string, t: number): string {
  if (a[0] !== '#' || b[0] !== '#' || a.length < 7 || b.length < 7) return a;
  const ch = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  const to = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${[1, 3, 5].map((i) => to(ch(a, i) * (1 - t) + ch(b, i) * t)).join('')}`;
}

/** Stroke colour of a series at rest: its own colour at its own alpha. */
export const strokeOf = (spec: MetricSeriesSpec): string => alpha(spec.color, spec.opacity ?? 1);

/** Fill colour of a bar: an unstacked bar is a wash behind the lines it annotates, a stacked one is opaque. */
export const barColorOf = (spec: MetricSeriesSpec): string =>
  alpha(spec.color, spec.opacity ?? (spec.stack ? 1 : 0.45));

/**
 * Plots a stacked series at the RUNNING TOTAL of the stacked series declared before it in its pane, per
 * sign, so a diverging stack grows up from zero with its positives and down with its negatives. A null
 * bucket stays a gap. The value is cumulative: every readout re-reads `spec.points` (see `ownValueAt`).
 */
export function stackedPoints(spec: MetricSeriesSpec, below: MetricSeriesSpec[]): MetricPoint[] {
  const base = { pos: new Map<number, number>(), neg: new Map<number, number>() };
  if (isStacked(spec))
    for (const other of below) {
      if (!isStacked(other)) continue;
      for (const p of other.points) {
        if (p.v == null || !Number.isFinite(p.v)) continue;
        const side = p.v < 0 ? base.neg : base.pos;
        side.set(p.t, (side.get(p.t) ?? 0) + p.v);
      }
    }
  return spec.points.map((p) => ({
    t: p.t,
    v:
      p.v == null || !Number.isFinite(p.v)
        ? null
        : p.v + ((p.v < 0 ? base.neg : base.pos).get(p.t) ?? 0),
  }));
}

/**
 * Draw order of a pane: uPlot paints later series on top. A stacked pane paints its stack top band
 * first (the bands are opaque and each covers the ones beneath); a series NOT in the stack (a target
 * line over the bands) is painted last. Declared order stays the stack order.
 */
export function paintOrder(series: MetricSeriesSpec[]): MetricSeriesSpec[] {
  const byPane = new Map<number, MetricSeriesSpec[]>();
  for (const s of series) {
    const group = byPane.get(s.pane ?? 0);
    if (group) group.push(s);
    else byPane.set(s.pane ?? 0, [s]);
  }
  const out: MetricSeriesSpec[] = [];
  for (const group of byPane.values()) {
    const back = group.filter((s) => s.back);
    const rest = group.filter((s) => !s.back);
    out.push(...back);
    if (!rest.some(isStacked)) out.push(...rest);
    else out.push(...rest.filter(isStacked).reverse(), ...rest.filter((s) => !isStacked(s)));
  }
  return out;
}

/** Per points array (one data version), the FIRST point of each second. Built once. */
const secIndex = new WeakMap<MetricPoint[], Map<number, MetricPoint>>();
function indexOf(points: MetricPoint[]): Map<number, MetricPoint> {
  let m = secIndex.get(points);
  if (!m) {
    m = new Map();
    for (const p of points) {
      const sec = Math.floor(p.t / 1000);
      if (!m.has(sec)) m.set(sec, p);
    }
    secIndex.set(points, m);
  }
  return m;
}

/** The spec's point at the second of `tMs` (the first in that second), or undefined. Second resolution, see `ownValueAt`. */
export function pointAt(spec: MetricSeriesSpec, tMs: number): MetricPoint | undefined {
  return indexOf(spec.points).get(Math.floor(tMs / 1000));
}

export function ownValueAt(spec: MetricSeriesSpec, tMs: number): number | null {
  // Compared at SECOND resolution: the chart is fed `floor(t / 1000)` and the crosshair hands
  // that back multiplied out, so a bucket whose ms are not a round second would never match.
  const p = pointAt(spec, tMs);
  return p?.v != null && Number.isFinite(p.v) ? p.v : null;
}

/**
 * The bucket the legend reports at rest: the LAST one this pane actually observed.
 *
 * Not simply the last bucket. A stacked pane fills every bucket with a truthful 0 for the
 * categories that saw nothing, so a trailing bucket in which the whole pane was quiet prints a
 * row of zeros under labels whose bands plainly have height. The last bucket with any activity is
 * the honest "latest" reading, and a category that was genuinely 0 there still prints 0.
 */
export function latestActiveTime(series: MetricSeriesSpec[]): number | null {
  const totals = new Map<number, number>();
  for (const s of series)
    for (const p of s.points)
      if (p.v != null && Number.isFinite(p.v))
        totals.set(p.t, (totals.get(p.t) ?? 0) + Math.abs(p.v));
  let best: number | null = null;
  for (const [t, sum] of totals) if (sum > 0 && (best == null || t > best)) best = t;
  // Every bucket quiet (or a single all-zero series): fall back to the last bucket we have.
  if (best == null) for (const [t] of totals) if (best == null || t > best) best = t;
  return best;
}

/** What a legend label reads at rest: the spec's own `resting` (the back's window figure) when it
 *  has one, else its value in the pane's latest active bucket `at`. */
export function restingValue(spec: MetricSeriesSpec, at: number | null): number | null {
  if (spec.resting !== undefined) return spec.resting;
  return at == null ? null : ownValueAt(spec, at);
}

/** Height of an axis from its visible range, or `fallback` when the axis has no range yet. `read`
 *  throws while the scale is not attached (a legend can format before its series is), which reads as

/** Legend text of a reading: the format's text, or the dash when there is no reading. */
export const legendReadout = (v: number | null, fmt: (v: number) => string): string =>
  v == null || !Number.isFinite(v) ? DASH : fmt(v);

/** True when there is data and none of it is below zero (null buckets ignored): the axis floor may then be
 *  0. An empty series says nothing about its sign, so it never floors. */
const nonNegCache = new WeakMap<MetricPoint[], boolean>();
export function nonNegative(points: MetricPoint[]): boolean {
  let r = nonNegCache.get(points);
  if (r === undefined) {
    r =
      points.some((p) => p.v != null && Number.isFinite(p.v)) &&
      points.every((p) => (p.v == null || p.v >= 0) && (p.lo == null || p.lo >= 0));
    nonNegCache.set(points, r);
  }
  return r;
}

/** Legend value nodes by series id. Ids can carry visitor telemetry, so they are matched as data. */
export function legendValueNodes(el: ParentNode): Map<string, HTMLElement> {
  const nodes = new Map<string, HTMLElement>();
  for (const n of el.querySelectorAll<HTMLElement>('[data-value]')) {
    const id = n.dataset.value;
    if (id != null) nodes.set(id, n);
  }
  return nodes;
}

/** One column of the aligned table: which series it is, the scale it draws on, and the negative half of a
 *  `negColor` bar series. */
export interface PaneColumn {
  spec: MetricSeriesSpec;
  scale: string;
  neg: boolean;
  /** A `range` series' two edges: `hi` is drawn from `v`, `lo` from `lo`. Absent on every other column. */
  bound?: 'lo' | 'hi';
}

/** `range` series: the fill alpha at rest (`opacity` overrides), the fill's ratio when faded, a faded edge's alpha, the edge width. */
export const RANGE_FILL_ALPHA = 0.2;
export const RANGE_DIM_RATIO = 0.5;
export const RANGE_EDGE_ALPHA = 0.5;
export const RANGE_EDGE_WIDTH = 1;

/** A range never stacks, as a contributor or a receiver: its edges are its own, not a running total. */
export const isStacked = (s: MetricSeriesSpec): boolean => s.stack === true && s.type !== 'range';

/** The column index of a range series' lower edge, or -1. The one lookup of every range consumer. */
export function loEdgeOf(cols: readonly PaneColumn[], spec: MetricSeriesSpec): number {
  return cols.findIndex((o) => o.spec === spec && o.bound === 'lo');
}

/**
 * One range point's edges, normalised: `hi` is the larger, `lo` the smaller, so the fill (dir -1) and the
 * pick always read the same band whatever order the data arrives in. A null edge stays a gap.
 */
export function rangeEdges(p: MetricPoint): { hi: number | null; lo: number | null } {
  if (p.v == null || p.lo == null) return { hi: p.v ?? null, lo: p.lo ?? null };
  return { hi: Math.max(p.v, p.lo), lo: Math.min(p.v, p.lo) };
}

/** A range edge's stroke: its own colour at rest, the faded alpha when the pane dims it. Never `opacity`: the fill carries that. */
export function rangeEdgeColor(spec: MetricSeriesSpec, dimmed: boolean): string {
  return dimmed ? alpha(spec.color, RANGE_EDGE_ALPHA) : spec.color;
}

/** The uPlot options of one range edge column (the stroke and width; dash and common fields are the caller's). */
export function rangeEdgeOptions(spec: MetricSeriesSpec, dimmed: boolean): { stroke: () => string; width: number } {
  return { stroke: () => rangeEdgeColor(spec, dimmed), width: RANGE_EDGE_WIDTH };
}

/** The fill of each `range` series of a pane: the uPlot series index of its upper and lower edge (column + 1). */
export function rangeBands(cols: readonly PaneColumn[]): { hi: number; lo: number; spec: MetricSeriesSpec }[] {
  const out: { hi: number; lo: number; spec: MetricSeriesSpec }[] = [];
  cols.forEach((c, k) => {
    if (c.bound !== 'hi') return;
    const lo = loEdgeOf(cols, c.spec);
    if (lo >= 0) out.push({ hi: k + 1, lo: lo + 1, spec: c.spec });
  });
  return out;
}

/**
 * The uPlot `bands` of a pane: one fill between each range series' two edges, upper edge first (dir -1). A band
 * with either edge hidden is left out. `hidden` and `dimmed` take a column index and a series id.
 */
export function rangeBandOptions(
  cols: readonly PaneColumn[],
  hidden: (col: number) => boolean,
  dimmed: (id: string) => boolean,
): { series: [number, number]; dir: -1; fill: () => string }[] {
  return rangeBands(cols)
    .filter((b) => !hidden(b.hi - 1) && !hidden(b.lo - 1))
    .map(({ hi, lo, spec }) => {
      const a = spec.opacity ?? RANGE_FILL_ALPHA;
      return { series: [hi, lo], dir: -1, fill: () => alpha(spec.color, dimmed(spec.id) ? a * RANGE_DIM_RATIO : a) };
    });
}

/** Aligned columns of ascending x (`xs`), one per table; a bucket a table lacks is null. Last value wins on
 *  a repeated second. */
export function alignSeries(
  tables: { xs: number[]; ys: (number | null)[] }[],
): [number[], ...(number | null)[][]] {
  const xs = [...new Set(tables.flatMap((t) => t.xs))].sort((a, b) => a - b);
  const at = new Map(xs.map((x, i) => [x, i]));
  return [
    xs,
    ...tables.map((t) => {
      const col: (number | null)[] = new Array<number | null>(xs.length).fill(null);
      t.xs.forEach((x, i) => {
        col[at.get(x)!] = t.ys[i]!;
      });
      return col;
    }),
  ];
}

/** Seconds (uPlot's x unit) and values of a series, with a zero a log axis cannot draw left as a gap. */
const columnOf = (pts: MetricPoint[], log: boolean, keep: (v: number) => boolean) => ({
  xs: pts.map((p) => Math.floor(p.t / 1000)),
  ys: pts.map((p) =>
    p.v == null || !Number.isFinite(p.v) || !keep(p.v) || (log && p.v === 0) ? null : p.v,
  ),
});

/** A series the reader hid: a table row names it by row key, a legend entry by id. */
export type HiddenTest = (spec: MetricSeriesSpec) => boolean;
const NONE_HIDDEN: HiddenTest = () => false;

/** The key a series is hidden and shown by, everywhere (legend, table toggle, memory): its row key, else its id. */
export const hideKey = (s: MetricSeriesSpec): string => s.rowKey ?? s.id;

/** The hidden test of a set of hide keys: a series is hidden iff its `hideKey` is in the set. */
export const hiddenBy = (keys: ReadonlySet<string>): HiddenTest => (keys.size === 0 ? NONE_HIDDEN : (s) => keys.has(hideKey(s)));

/**
 * One pane as uPlot data: columns in paint order (x first), a `negColor` bar series split into its positive
 * and negative halves so each takes its own colour. Stacked series are plotted at their running total of the
 * VISIBLE series below them: a hidden leg keeps its column (indices never move, so no plot rebuild) but leaves
 * the stack, so the bands above it close the gap. Nothing else is recomputed: an aggregate keeps its true value.
 */
export function paneTable(specs: MetricSeriesSpec[], pane: MetricPaneSpec, hidden: HiddenTest = NONE_HIDDEN) {
  const cols: PaneColumn[] = [];
  const tables: { xs: number[]; ys: (number | null)[] }[] = [];
  for (const s of paintOrder(specs)) {
    const log = pane.log === true;
    const scale = plotScale(s);
    if (s.type === 'range') {
      // Two edge columns, never stacked: the upper and lower edges, normalised per point.
      cols.push({ spec: s, scale, neg: false, bound: 'hi' }, { spec: s, scale, neg: false, bound: 'lo' });
      const edges = s.points.map((p) => ({ t: p.t, ...rangeEdges(p) }));
      tables.push(
        columnOf(edges.map((e) => ({ t: e.t, v: e.hi })), log, () => true),
        columnOf(edges.map((e) => ({ t: e.t, v: e.lo })), log, () => true),
      );
      continue;
    }
    const pts = stackedPoints(s, specs.slice(0, specs.indexOf(s)).filter((o) => !hidden(o)));
    if (s.negColor && s.type === 'histogram') {
      cols.push({ spec: s, scale, neg: false }, { spec: s, scale, neg: true });
      tables.push(columnOf(pts, log, (v) => v >= 0), columnOf(pts, log, (v) => v < 0));
    } else {
      cols.push({ spec: s, scale, neg: false });
      tables.push(columnOf(pts, log, () => true));
    }
  }
  return { cols, data: alignSeries(tables) };
}

/** A series' identity for a plot rebuild: anything the drawn series, axes or autoscale depend on. */
export function seriesShape(series: readonly MetricSeriesSpec[]): string {
  return series
    .map((s) =>
      [
        s.id, s.label, s.type, s.color, s.pane ?? 0, s.scale ?? 'right', s.scaleKey ?? '', s.stack ? 1 : 0,
        s.negColor ?? '', s.dashed ? 1 : 0, s.format ?? '', s.zeroBase ?? '', s.zeroCentred ? 1 : 0,
        s.overlay ? 1 : 0, s.tag ?? '', s.extent ? 1 : 0, s.opacity ?? '',
      ].join('~'),
    )
    .join('|');
}

/** Autoscale rule of one scale: what its series may open to. */
export interface ScaleRule {
  /** The axis opens at 0 (linear, non-negative data that is zero-based). */
  floorAtZero: boolean;
  /** A log axis: multiplicative margins, never a value at or below zero. */
  log: boolean;
  zeroCentred: boolean;
  bounds?: [number, number];
  top: number;
  bottom: number;
}

/** The rule of the scale `key` over its `specs`. Zero-base and bounds are the caller's; the margins are the
 *  TVLC ones (12% top, 2% bottom for non-negative data, else 8%). `log` is the axis mode (pane log or the picker). */
export function scaleRule(specs: MetricSeriesSpec[], pane: MetricPaneSpec, key: string, log = pane.log === true): ScaleRule {
  const nonNeg = specs.length > 0 && specs.every((s) => nonNegative(s.points));
  // A band is not a filled area from zero: its edges open the axis, not the floor.
  const zeroBased =
    specs.some((s) => s.zeroBase === true) || specs.some((s) => s.type !== 'line' && s.type !== 'range' && s.zeroBase !== false);
  return {
    floorAtZero: nonNeg && zeroBased && !log && !key.startsWith('h:'),
    log,
    zeroCentred: pane.zeroCentred === true || specs.some((s) => s.zeroCentred === true),
    bounds: key === 'y' ? pane.bounds : undefined,
    top: pane.topInset ?? 0.12,
    bottom: nonNeg ? 0.02 : 0.08,
  };
}

/**
 * The y window of a scale holding the visible values [lo, hi]: bounds clamp first, then the zero floor or
 * the zero-centre, then the margins. All zeros is a unit band, never a sliver. A log axis takes multiplicative
 * margins and never a value at or below zero: uPlot's log extent holds positive values only, so `lo` is the
 * smallest positive visible value, and a bound that lands at or below it clamps to it.
 */
export function fitRange(lo: number, hi: number, r: ScaleRule): { min: number; max: number } {
  let a = lo;
  let b = hi;
  if (r.bounds) {
    a = Math.max(a, r.bounds[0]);
    b = Math.min(b, r.bounds[1]);
  }
  if (r.log) {
    const min = Math.max(a / (1 + r.bottom), Number.MIN_VALUE);
    return { min, max: Math.max(b, min) * (1 + r.top) };
  }
  if (r.zeroCentred) {
    const [m0, m1] = zeroCentre(a, b);
    return padRange(m0, m1, ZERO_MARGINS.top, ZERO_MARGINS.bottom);
  }
  const min = r.floorAtZero ? 0 : a;
  if (min === 0 && b === 0) return { min: 0, max: 1 };
  return padRange(min, b, r.top, r.bottom);
}

function padRange(lo: number, hi: number, top: number, bottom: number): { min: number; max: number } {
  const span = hi - lo || Math.abs(hi) || 1;
  return { min: lo - span * bottom, max: hi + span * top };
}

/** Share of the background a faded stacked band takes: it stays opaque, so the bands beneath never show through. */
export const DIM_MIX = 0.75;
/** Alpha factor of a faded line or unstacked mark. */
export const DIM_ALPHA = 0.25;

/**
 * The colour a series fades to while another one is emphasised. A stacked band or bar blends toward the background
 * `bg` and stays opaque (a translucent band would show the bands painted under it); a line or an unstacked mark keeps
 * its hue at a quarter of its alpha. `neg`: the negative half of a `negColor` bar.
 */
export function dimColor(spec: MetricSeriesSpec, neg: boolean, bg: string): string {
  const hue = neg && spec.negColor ? spec.negColor : spec.color;
  if (spec.stack && spec.type !== 'line') return mix(hue, bg, DIM_MIX);
  if (neg && spec.negColor) return alpha(hue, DIM_ALPHA);
  const rest = spec.opacity ?? (spec.type === 'histogram' ? 0.45 : 1);
  return alpha(hue, rest * DIM_ALPHA);
}

/**
 * The ids of the series a hover emphasises: by series id when the hover names one (a legend entry, a plot pick, a
 * bar segment), else by row key (a table row). A hidden series is never emphasised; no visible match is no emphasis.
 */
export function emphasisOf(series: readonly MetricSeriesSpec[], hover: { key: string; seriesId?: string } | null, hidden: HiddenTest): Set<string> {
  const out = new Set<string>();
  if (!hover) return out;
  for (const s of series) {
    const hit = hover.seriesId ? hover.seriesId === s.id : hover.key === (s.rowKey ?? s.id);
    if (hit && !hidden(s)) out.add(s.id);
  }
  return out;
}

/** The slice of a uPlot the pick reads: the drawn columns, their visibility and the value-to-pixel map. */
export interface PickPlot {
  data: ArrayLike<ArrayLike<number | null> | null | undefined>;
  series: ArrayLike<{ show?: boolean } | undefined>;
  scales: Record<string, { min?: number | null } | undefined>;
  valToPos(v: number, scale: string): number;
}

/** Distance (CSS px) within which the pointer picks a line. */
export const LINE_PICK_PX = 8;

/**
 * The series under the pointer at bucket `idx`, `y` px from the plot top, in O(columns): the topmost drawn wins.
 * A line within LINE_PICK_PX first (the nearest; a tie goes to the one painted later), then the band or bar that
 * contains `y`, in three passes: unstacked `overlay` bars (painted over the stack); then stacked marks (topmost
 * first), each spanning from the stack beneath it to its top (both read from the drawn table); then the other
 * unstacked marks, from zero (the scale floor on a log axis). This is NOT paint order: `paintOrder` paints non-`back`
 * unstacked series after the stack, but the pick deliberately checks the stack first, so a translucent unstacked zone
 * (e.g. a toll zone from 0 to a bound) never steals the band it overlaps. A hidden column or a `pick: false` series is
 * never picked: the pointer falls through to whatever else contains `y`.
 * `bands: false` (a % view, whose rebased values are not stack sums) picks lines only.
 */
export function pickSeries(u: PickPlot, idx: number | null | undefined, cols: readonly PaneColumn[], y: number | null | undefined, bands = true): MetricSeriesSpec | null {
  if (idx == null || idx < 0 || y == null || y < 0) return null;
  const at = (k: number) => {
    if (k < 0 || u.series[k + 1]?.show === false || cols[k]!.spec.pick === false) return null;
    const v = u.data[k + 1]?.[idx];
    return v == null || !Number.isFinite(v) ? null : v;
  };
  let best: MetricSeriesSpec | null = null;
  let dist = LINE_PICK_PX;
  for (let k = cols.length - 1; k >= 0; k--) {
    const c = cols[k]!;
    if (c.spec.type !== 'line') continue;
    const v = at(k);
    if (v == null) continue;
    const d = Math.abs(u.valToPos(v, c.scale) - y);
    if (d < dist) {
      dist = d;
      best = c.spec;
    }
  }
  if (best || !bands) return best;
  const xs = u.data[0];
  const tMs = xs?.[idx] == null ? null : xs[idx]! * 1000;
  // Pass 0: unstacked overlays (painted over the stack); 1: stacked bands; 2: the other unstacked marks.
  const pass = (s: MetricSeriesSpec) => (isStacked(s) ? 1 : s.overlay ? 0 : 2);
  for (let p = 0; p < 3; p++) {
    for (let k = cols.length - 1; k >= 0; k--) {
      const c = cols[k]!;
      if (c.spec.type === 'line' || c.bound === 'lo' || pass(c.spec) !== p) continue;
      const v = at(k);
      if (v == null) continue;
      // A band is picked between its own two edges: its lower edge is the base, not zero.
      const lower = c.bound === 'hi' ? at(loEdgeOf(cols, c.spec)) : null;
      if (c.bound === 'hi' && lower == null) continue;
      const own = p === 1 && tMs != null ? ownValueAt(c.spec, tMs) : null;
      const base = c.bound === 'hi' ? lower! : own == null ? 0 : v - own;
      const top = u.valToPos(v, c.scale);
      let bottom = u.valToPos(base, c.scale);
      if (!Number.isFinite(bottom)) {
        const floor = u.scales[c.scale]?.min;
        bottom = floor == null ? Number.NaN : u.valToPos(floor, c.scale);
      }
      if (!Number.isFinite(top) || !Number.isFinite(bottom)) continue;
      if (y >= Math.min(top, bottom) && y <= Math.max(top, bottom)) return c.spec;
    }
  }
  return null;
}

/** The slice of a uPlot `syncShow` drives. */
export interface ShowPlot {
  series: ArrayLike<{ show?: boolean } | undefined>;
  batch(fn: () => void): void;
  setSeries(i: number, opts: { show: boolean }, fire?: boolean): void;
}

/**
 * Puts every column's visibility on the hidden set, in one batch: only the columns that change are touched, so a
 * hide re-ranges the axes once and never rebuilds the plot. Both halves of a `negColor` bar follow their series.
 * Returns the number of columns changed.
 */
export function syncShow(u: ShowPlot, cols: readonly PaneColumn[], hidden: HiddenTest): number {
  const todo: [number, boolean][] = [];
  cols.forEach((c, k) => {
    const on = !hidden(c.spec);
    if ((u.series[k + 1]?.show ?? true) !== on) todo.push([k + 1, on]);
  });
  if (todo.length) u.batch(() => todo.forEach(([i, show]) => u.setSeries(i, { show }, false)));
  return todo.length;
}
