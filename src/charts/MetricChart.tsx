/**
 * MetricChart: the metrics-page time-series chart, on uPlot.
 *
 * One uPlot per pane, stacked in a column. Every pane shares x through `uPlot.sync` (cursor by value) and
 * the user's window is mirrored to the group. Only the bottom pane draws the time axis.
 *
 * `range` / `grid` pin the x window the tab queried, so charts stacked in a column share one x axis. A
 * window change drops the user's zoom; a data push keeps it. Only a gesture emits a user range.
 */
import type uPlot from 'uplot';
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { cn } from '../lib/cn';
import { useModalRoute } from '../lib/modalRoute';
import { openPopout } from '../lib/popout';
import { useTheme } from '../lib/theme';
import { usePhone } from '../lib/useMedia';
import { PageState } from '../ui/Feedback';
import { Tooltip } from '../ui/FloatingPanel';
import { HeaderBar } from '../ui/Panel';
import { DataSpinner } from '../ui/Spinner';
import { ExpandCell } from '../ui/toolbar';
import { ChartShell } from './ChartShell';
import { ExportPick, ScalePick } from './ChartTools';
import { crossGrid } from './crossGrid';
import { NO_VIEW, type ScaleMode, type XView, noteXWrite, presentData, viewX } from './paneX';
import {
  DASH,
  type Plot,
  type PlotData,
  type PlotOptions,
  type Range,
  baseOptions,
  barsPath,
  cursorSync,
  fadeFill,
  formatTick,
  interact,
  joinGutter,
  mirrorRange,
  resetGutter,
  tags,
  timeAxis,
  usePlot,
  valueAxis,
} from './uplot';
import { SERIES_HIGHLIGHT, useSeriesHover } from './SeriesHover';
import {
  type MetricPaneSpec,
  type MetricSeriesSpec,
  type MetricValueFormat,
  type PaneColumn,
  alpha,
  barColorOf,
  fitRange,
  formatter,
  latestActiveTime,
  legendReadout,
  legendValueNodes,
  overlayTagOwners,
  ownValueAt,
  paneTable,
  plotScale,
  restingValue,
  scaleKeyOf,
  scaleRule,
  seriesShape,
  strokeOf,
  trimZeros,
} from './metricChartMath';

export type {
  MetricPaneSpec,
  MetricPoint,
  MetricSeriesSpec,
  MetricSeriesType,
  MetricValueFormat,
} from './metricChartMath';
export {
  latestActiveTime,
  legendValueNodes,
  ownValueAt,
  restingValue,
  stackedPoints,
} from './metricChartMath';

/** Mounted plots of each sync group, so a table row can put every crosshair on one bucket. */
const members = new Map<string, Set<RefObject<Plot | null>>>();

/** Set while a table row drives the crosshair: the plots move, but the hover is not the user's. */
let synthetic = false;

/** Points every plot of the group `id` at the bucket holding `tMs` (null: off the plots). */
export function highlightSyncTime(id: string, tMs: number | null): void {
  const sec = tMs == null ? null : Math.floor(tMs / 1000);
  synthetic = true;
  try {
    for (const ref of members.get(id) ?? []) {
      const u = ref.current?.u;
      if (!u) continue;
      if (sec == null) u.setCursor({ left: -10, top: -10 });
      else u.setCursor({ left: u.valToPos(sec, 'x'), top: u.over.clientHeight / 2 });
    }
  } finally {
    synthetic = false;
  }
}

/** Crawlers and headless renderers get the empty state only: no chart is built for them. */
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|embedly|quora|outbrain|pinterest|vkshare|w3c_validator|whatsapp|headless|playwright|puppeteer|semrush|ahrefs|mj12/i;
const isBot = () => typeof navigator !== 'undefined' && BOT.test(navigator.userAgent || '');

/** Gives each chart without a syncId its own gutter group. */
let chartSeq = 0;

/** Legend entries shown before "+N more". */
export const LEGEND_MAX = 8;

/** The id a chart is known by in the URL and the group. */
export const chartKey = (title: string) =>
  `chart-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

/** Download rows: one per bucket (ms), one column per series, null where it has no point. A label shared by
 *  two series (one symbol in two pools) gets its id appended, never overwritten. */
export function exportRows(series: MetricSeriesSpec[]): Record<string, number | null>[] {
  const seen = new Map<string, number>();
  for (const s of series) seen.set(s.label, (seen.get(s.label) ?? 0) + 1);
  const cols = series.map((s) => ((seen.get(s.label) ?? 0) > 1 ? `${s.label} (${s.id})` : s.label));
  const blank = Object.fromEntries(cols.map((c) => [c, null]));
  const rows = new Map<number, Record<string, number | null>>();
  series.forEach((s, i) => {
    for (const p of s.points) {
      const r = rows.get(p.t) ?? { time: p.t, ...blank };
      r[cols[i]!] = p.v;
      rows.set(p.t, r);
    }
  });
  return [...rows.values()].sort((a, b) => a.time! - b.time!);
}

const csvCell = (x: string | number | null) => {
  const s = x == null ? '' : String(x);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The download as CSV: a UTC ISO time, then one column per series. */
export function exportCsv(series: MetricSeriesSpec[]): string {
  const rows = exportRows(series);
  const cols = Object.keys(rows[0] ?? {}).filter((k) => k !== 'time');
  const head = ['time_utc', ...cols].map(csvCell).join(',');
  return [head, ...rows.map((r) => [new Date(r.time!).toISOString(), ...cols.map((c) => r[c]!)].map(csvCell).join(','))].join('\n');
}

/** The data range of the visible window of one uPlot scale, or null when that scale has no visible value. */
function windowExtent(u: uPlot, key: string): [number, number] | null {
  const { min, max } = u.scales.x;
  const xs = u.data[0] as ArrayLike<number>;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < u.series.length; i++) {
    const s = u.series[i]!;
    if (!s.show || s.scale !== key) continue;
    const ys = u.data[i] as ArrayLike<number | null>;
    for (let j = 0; j < xs.length; j++) {
      const v = ys[j];
      const t = xs[j]!;
      if (v == null || (min != null && t < min) || (max != null && t > max)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The window a chart is pinned to: `[from, to]` in ms. */
type Win = { from: number; to: number } | null;

/** The accounting unit a usd-format value reads in: each point divided by `rateAt` at its time (null: no rate). */
export interface MetricUnit {
  suffix: string;
  rateAt: (tMs?: number) => number | null;
}

/** The formatter of one format; a usd value reads in the accounting unit when one is set. */
function fmtIn(kind: MetricValueFormat, span: number | undefined, unit?: MetricUnit): (v: number) => string {
  const f = formatter(kind, span);
  return unit && kind === 'usd' ? (v) => `${f(v).replace('$', '')} ${unit.suffix}` : f;
}

/** The series in the accounting unit (usd-format series only). */
function inUnit(series: MetricSeriesSpec[], panes: MetricPaneSpec[], unit?: MetricUnit): MetricSeriesSpec[] {
  if (!unit) return series;
  const at = (v: number | null | undefined, t?: number) => {
    const r = unit.rateAt(t);
    return v == null || !r ? null : v / r;
  };
  return series.map((s) => {
    const pane = panes[s.pane ?? 0] ?? {};
    const kind = s.format ?? ((s.scale ?? 'right') === 'left' ? pane.leftFormat : pane.format) ?? pane.format ?? 'usd';
    if (kind !== 'usd') return s;
    return {
      ...s,
      points: s.points.map((p) => ({ ...p, v: at(p.v, p.t) })),
      ...(s.resting === undefined ? {} : { resting: at(s.resting) }),
    };
  });
}

/** Same aligned table: every column equal, so a push of unchanged points reaches neither setData nor apply. */
function sameData(a: PlotData, b: PlotData): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((col, i) => {
    const x = col as ArrayLike<number | null>;
    const y = b[i] as ArrayLike<number | null>;
    if (x.length !== y.length) return false;
    for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) return false;
    return true;
  });
}

/** Tail of the pane's time axis: the kit axis, with the left-edge label dropped where the edge is too narrow to hold it. */
const EDGE_LABEL_PX = 18;
function paneTimeAxis(show: boolean): uPlot.Axis {
  return {
    ...timeAxis(show),
    values: (u: uPlot, splits: number[]) => splits.map((s) => (s == null || u.valToPos(s, 'x') < EDGE_LABEL_PX ? '' : formatTick(s))),
  };
}

interface PaneProps {
  index: number;
  group: { specs: MetricSeriesSpec[]; pane: MetricPaneSpec; cols: PaneColumn[]; data: PlotData };
  showTime: boolean;
  win: Win;
  /** The tab range the user's zoom belongs to: a new range drops the zoom, a push keeps it. */
  resetKey: string;
  unit?: MetricUnit;
  scale: ScaleMode;
  /** The series the pointer or a table row is on: the others fade. */
  emphasis: string | null;
  syncId?: string;
  /** Gutter group: the widest value axis of the group sets every member's width. */
  gutter: string;
  narrow: boolean;
  /** Every pane's autoscale span, keyed `pane|scale`, read by the tick and legend decimals. */
  spans: Map<string, number>;
  /** The mounted panes by index: the export reads their canvases. */
  plots: (RefObject<Plot | null> | undefined)[];
  onCursor: (ms: number | null, user: boolean) => void;
  onRange: (min: number, max: number) => void;
}

/** One pane: a uPlot of its series. Rebuilt on a shape change, pushed on a data change, never rescaled by one. */
function Pane(props: PaneProps) {
  const host = useRef<HTMLDivElement>(null);
  const L = useRef(props);
  L.current = props;
  const ctl = useRef<{ rearm(x?: Range): void } | null>(null);
  // The user's view of x, kept per tab range (`key`). A peer's mirrored zoom counts too.
  const view = useRef<{ key: string; v: XView }>({ key: '', v: NO_VIEW });
  // Set while we write x or data ourselves: any other x write is the user's (or a peer's mirror).
  const writing = useRef(false);
  // The next ready is a new plot: it takes the window even if the user had zoomed the old one.
  const fresh = useRef(true);
  const { theme } = useTheme();
  // Unchanged points keep their array, so a push that carries nothing new reaches neither setData nor apply.
  const dataRef = useRef(props.group.data);
  if (!sameData(dataRef.current, props.group.data)) dataRef.current = props.group.data;
  const data = dataRef.current;
  // The window end moves with the clock: it is keyed to the minute, and only applied while untouched.
  const at = `${props.resetKey}|${props.win ? `${props.win.from}:${Math.floor(props.win.to / 60_000)}` : ''}`;

  /** Re-fits every y scale to the visible window: the hidden overlays here, the right axis by `rearm`. */
  const fit = (u: uPlot) => {
    const p = L.current;
    for (const key of new Set(p.group.cols.map((c) => c.scale))) {
      if (key === 'y') continue;
      const ext = windowExtent(u, key);
      if (!ext) continue;
      const specs = p.group.specs.filter((s) => plotScale(s) === key);
      const r = fitRange(ext[0], ext[1], scaleRule(specs, p.group.pane, key));
      p.spans.set(`${p.index}|${key}`, r.max - r.min);
      u.setScale(key, r);
    }
    ctl.current?.rearm();
  };

  /**
   * Writes x and refits y to it in the same batch. Only the write is ours: the setScale hook takes any other x
   * change as the user's. uPlot fires that hook from its commit, which a plain setScale defers to a microtask,
   * so the write is batched to fire it here.
   */
  const setX = (u: uPlot, r: Range) => {
    writing.current = true;
    try {
      u.batch(() => {
        u.setScale('x', r);
        ctl.current?.rearm(r);
      });
    } finally {
      writing.current = false;
    }
  };

  /** The data the scale mode draws over the visible window (linear draws the data as is). Once the plot is ready. */
  const present = (u: uPlot) => {
    const p = L.current;
    if (p.scale === 0 || writing.current || u.status !== 1) return;
    writing.current = true;
    try {
      u.setData(presentData(p.group.data, p.scale, u.scales.x.min!, u.scales.x.max!) as PlotData, false);
    } finally {
      writing.current = false;
    }
  };

  /** Puts x on the user's view or the tab window, then shows the scale mode's data and fits y. A push never moves a zoomed x. */
  const apply = (u: uPlot) => {
    const p = L.current;
    const first = fresh.current;
    fresh.current = false;
    if (p.resetKey !== view.current.key) {
      view.current = { key: p.resetKey, v: NO_VIEW };
      resetGutter(p.gutter);
    }
    const { v } = view.current;
    if (first || !v.touched) {
      const r = viewX(v, p.win, u.data[0] as ArrayLike<number>);
      if (r) setX(u, r);
    }
    present(u);
    fit(u);
  };

  const build = (): PlotOptions => {
    const p = L.current;
    fresh.current = true;
    const { pane, specs, cols } = p.group;
    const fmtKind = p.scale === 2 ? 'pct' : (pane.format ?? 'usd');
    const fmt = (v: number) => {
      const t = trimZeros(fmtIn(fmtKind, p.spans.get(`${p.index}|y`), p.unit)(v));
      return p.narrow ? t.replace(/ bps$/, 'bp') : t;
    };
    const owners = overlayTagOwners(specs);
    const last: { idx: number; color: string }[] = [];
    // Read at each draw: a new emphasis only repaints.
    const dimmed = (id: string) => L.current.emphasis != null && L.current.emphasis !== id;
    const series: uPlot.Series[] = cols.map((c, i) => {
      const s = c.spec;
      const tagged = !(s.overlay && s.type === 'histogram') && s.tag !== false;
      const owner = owners.get(scaleKeyOf(s));
      if (!c.neg && tagged && (owner == null || owner === s.id) && !p.narrow && !s.stack && !s.extent && c.scale === 'y')
        last.push({ idx: i + 1, color: s.color });
      const common = { label: s.label, scale: c.scale, show: true, spanGaps: false, points: { show: false } };
      if (s.type === 'histogram') {
        const bar = () => {
          const rest = c.neg && s.negColor ? s.negColor : barColorOf(s);
          if (!dimmed(s.id)) return rest;
          return c.neg && s.negColor ? alpha(s.negColor, 0.5) : alpha(s.color, (s.opacity ?? (s.stack ? 1 : 0.45)) * 0.5);
        };
        return { ...common, paths: barsPath([0.6, 100]), stroke: bar, fill: bar };
      }
      const dash = s.dashed ? DASH : undefined;
      const stroke = () => (dimmed(s.id) ? alpha(s.color, (s.opacity ?? 1) * 0.5) : strokeOf(s));
      if (s.type === 'area') {
        const top = s.stack ? 1 : 0.28;
        const bottom = s.stack ? 1 : 0.02;
        return {
          ...common,
          stroke,
          width: 2,
          dash,
          fill: (u: uPlot) => (dimmed(s.id) ? fadeFill(s.color, top / 2, bottom / 2) : fadeFill(s.color, top, bottom))(u),
        };
      }
      return { ...common, stroke, width: 2, dash };
    });
    const distr = pane.log || p.scale === 1 ? 3 : 1;
    const scales: Record<string, uPlot.Scale> = { x: { time: true }, y: { distr } };
    for (const c of cols) scales[c.scale] ??= { distr };
    const it = interact({
      onUserRange: (u, min, max) => {
        if (L.current.syncId) mirrorRange(L.current.syncId, u, min, max);
        L.current.onRange(min, max);
      },
      yRange: (_u, lo, hi) => {
        const q = L.current;
        const r = fitRange(lo, hi, scaleRule(q.group.specs.filter((s) => plotScale(s) === 'y'), q.group.pane, 'y'));
        q.spans.set(`${q.index}|y`, r.max - r.min);
        return r;
      },
    });
    ctl.current = it;
    const hasRight = cols.some((c) => c.scale === 'y');
    return {
      ...baseOptions(),
      cursor: { ...baseOptions().cursor, ...(props.syncId ? { sync: cursorSync(props.syncId) } : {}) },
      scales,
      axes: [paneTimeAxis(L.current.showTime), { ...valueAxis(fmt, 1, 'y', p.gutter), show: hasRight }],
      series: [{}, ...series],
      plugins: [it.plugin, crossGrid(), tags({ fmt, last, scale: 'y', timeChip: L.current.showTime })],
      hooks: {
        ready: [(u: uPlot) => apply(u)],
        setScale: [
          (u: uPlot, key: string) => {
            if (key !== 'x') return;
            // Any x write we did not make is the user's gesture or a peer's mirror: it becomes the view to keep.
            view.current.v = noteXWrite(view.current.v, u.status === 1, writing.current, { min: u.scales.x.min!, max: u.scales.x.max! });
            present(u);
            fit(u);
          },
        ],
        setCursor: [
          (u: uPlot) => {
            const i = u.cursor.idx;
            L.current.onCursor(i == null || i < 0 ? null : (u.data[0] as ArrayLike<number>)[i]! * 1000, !synthetic);
          },
        ],
      },
    };
  };

  const shape = `${theme}|${props.narrow}|${props.showTime}|${props.syncId ?? ''}|${props.scale}|${JSON.stringify(props.group.pane)}|${seriesShape(props.group.specs)}`;
  const plot = usePlot(host, build, data, shape);

  useLayoutEffect(() => {
    const u = plot.current?.u;
    if (u) apply(u);
  }, [data, at]);

  useLayoutEffect(() => {
    plot.current?.u?.redraw(false);
  }, [props.emphasis]);

  useLayoutEffect(() => joinGutter(props.gutter, () => plot.current?.redraw()), [props.gutter]);

  useLayoutEffect(() => {
    props.plots[props.index] = plot;
    return () => {
      props.plots[props.index] = undefined;
    };
  }, [props.index]);

  useLayoutEffect(() => {
    const key = props.syncId;
    if (!key) return;
    const set = members.get(key) ?? new Set<RefObject<Plot | null>>();
    members.set(key, set);
    set.add(plot);
    return () => {
      set.delete(plot);
      if (set.size === 0) members.delete(key);
    };
  }, [props.syncId]);

  return (
    <div
      ref={host}
      className={cn('relative min-h-0 min-w-0', props.index > 0 && 'border-t border-[var(--border-color)]')}
      style={{ flex: `${props.group.pane.stretch ?? 1} 1 0` }}
    />
  );
}

export interface MetricChartProps {
  title?: string;
  /** Replaces the title text in the header only (e.g. a glossary link). `title` still names the chart. */
  titleNode?: preact.ComponentChildren;
  /** Stable identity for the URL and the full-size view. The title can carry a period; the id must not. */
  id?: string;
  series: MetricSeriesSpec[];
  panes?: MetricPaneSpec[];
  /** Standalone use. Inside a grid the cell owns the height. */
  height?: number;
  loading?: boolean;
  /** A PERMANENT read failure: the shared error state with this line, never a spinner. */
  error?: string;
  emptyMessage?: string;
  actions?: preact.ComponentChildren;
  /** Queried window, in ms. Pins the x axis so stacked charts align. */
  range?: { from: number; to: number };
  /** The group window, in ms. Takes precedence over `range`. */
  grid?: { from: number; to: number };
  /** Stacked charts share one x axis: only the bottom one draws it. */
  timeAxis?: boolean;
  /** Shared group id: zoom, pan and crosshair stay aligned across sibling charts. */
  syncId?: string;
  /** Crosshair time (ms) while the cursor is over data; null on leave. */
  onHoverTime?: (t: number | null) => void;
  /** Visible-range changes the USER caused, floored and ceiled to the minute. */
  onViewportChange?: (fromMs: number, toMs: number) => void;
  /** Shows usd-format values in the accounting unit. Memoise it: a new object re-reads every point. */
  unit?: MetricUnit;
  /** The window is still loading behind the shown data: the header reads "Loading window". */
  held?: boolean;
  /** A line under the legend: a series the chart draws on its own lattice, named as such. */
  note?: string;
  /** Drops the legend strip: a table beside the chart already prints every figure. Full size keeps it. */
  hideLegend?: boolean;
  /** Row key -> series colour, published on each colour change so a table beside the chart can tint its labels. Empty on unmount. */
  onColors?: (colors: ReadonlyMap<string, string>) => void;
  className?: string;
}

export function MetricChart({
  title,
  titleNode,
  id,
  series,
  panes = [{}],
  height,
  loading = false,
  error,
  emptyMessage = 'No data in range',
  actions,
  range,
  grid,
  timeAxis: showAxis = true,
  syncId,
  onHoverTime,
  onViewportChange,
  unit,
  held = false,
  note,
  hideLegend = false,
  onColors,
  className,
}: MetricChartProps) {
  const narrow = usePhone();
  const gutter = useMemo(() => syncId ?? `chart-${++chartSeq}`, [syncId]);
  const { active, bindings } = useSeriesHover();
  const fsKey = id ?? (title ? chartKey(title) : '\0');
  const [full, setFull] = useModalRoute(fsKey);
  const [scale, setScale] = useState<ScaleMode>(0);
  const paneRefs = useRef<(RefObject<Plot | null> | undefined)[]>([]).current;
  const inPopout = typeof window !== 'undefined' && window.name.startsWith('btr-metric-');
  const closeFull = () => (inPopout ? window.close() : setFull(false));

  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      closeFull();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = prev;
    };
  }, [full, inPopout]);

  const win: Win = grid ?? range ?? null;
  const count = Math.max(1, panes.length, ...series.map((s) => (s.pane ?? 0) + 1));
  const paneKey = JSON.stringify(panes);
  const shown = useMemo(() => inUnit(series, panes, unit), [series, paneKey, unit]);
  const groups = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const specs = shown.filter((s) => (s.pane ?? 0) === i);
        const pane = panes[i] ?? {};
        const { cols, data } = paneTable(specs, pane);
        return { specs, pane, cols, data };
      }),
    [shown, paneKey, count],
  );
  const hasData = useMemo(
    () => series.some((s) => s.points.some((p) => p.v != null && Number.isFinite(p.v))),
    [series],
  );

  // The legend and the tick decimals. `hover` is the bucket under the cursor (null: the resting figure).
  const legendRef = useRef<HTMLDivElement>(null);
  const spans = useRef(new Map<string, number>()).current;
  const hover = useRef<number | null>(null);
  const onHoverRef = useRef(onHoverTime);
  onHoverRef.current = onHoverTime;
  const onViewportRef = useRef(onViewportChange);
  onViewportRef.current = onViewportChange;
  // Colours of the first series naming each row key (a split's own hue; the aggregate's own).
  const colorKey = series.map((s) => `${s.rowKey ?? s.id}=${s.color}`).join('|');
  useEffect(() => {
    if (!onColors) return;
    const m = new Map<string, string>();
    for (const s of series) if (!m.has(s.rowKey ?? s.id)) m.set(s.rowKey ?? s.id, s.color);
    onColors(m);
    return () => onColors(new Map());
  }, [colorKey, onColors]);
  const raf = useRef<number | null>(null);
  const pending = useRef<number | null>(null);

  const paint = (ms: number | null) => {
    const el = legendRef.current;
    if (!el) return;
    const at = latestActiveTime(shown);
    const nodes = legendValueNodes(el);
    for (const s of shown) {
      const node = nodes.get(s.id);
      if (!node) continue;
      const raw = ms != null ? ownValueAt(s, ms) : restingValue(s, at);
      const pane = panes[s.pane ?? 0] ?? {};
      const fmtKind = s.format ?? (s.scale === 'left' ? pane.leftFormat : pane.format) ?? pane.format ?? 'usd';
      const span = spans.get(`${s.pane ?? 0}|${plotScale(s)}`);
      node.textContent = legendReadout(raw, (v) => trimZeros(fmtIn(fmtKind, span, unit)(v)));
      const entry = node.parentElement;
      if (entry && s.detail) {
        const d = ms != null ? s.detail(ms) : null;
        if (d) entry.title = d;
        else entry.removeAttribute('title');
      }
    }
  };
  // The strip mounts with the full-size view or without a linked table: its figures are painted then too.
  const showLegend = full || !hideLegend;
  useEffect(() => paint(hover.current), [shown, paneKey, showLegend]);
  useEffect(
    () => () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
    },
    [],
  );

  // A table row's synthetic crosshair repaints the legend but is not a hover: it never reaches the tables.
  const onCursor = (ms: number | null, user: boolean) => {
    hover.current = ms;
    paint(ms);
    if (!user || !onHoverRef.current) return;
    pending.current = ms;
    raf.current ??= requestAnimationFrame(() => {
      raf.current = null;
      onHoverRef.current?.(pending.current);
    });
  };

  const onRange = (min: number, max: number) => {
    const emit = onViewportRef.current;
    if (!emit) return;
    emit(Math.floor(min / 60) * 60_000, Math.ceil(max / 60) * 60_000);
  };

  const hasMatch = active != null && series.some((s) => active.seriesId === s.id);
  const emphasis = hasMatch && active ? active.seriesId : null;

  if (error) {
    return (
      <div className={cn('relative min-h-0 h-full flex items-center justify-center', className)}>
        <PageState kind="error" message={error} />
      </div>
    );
  }
  if (isBot() && !hasData) return <ChartShell empty emptyMessage={emptyMessage} height={height} className={className} />;

  return (
    <div
      className={cn('flex flex-col min-h-0 h-full', full && 'fixed inset-0 z-fullscreen bg-bg-1', className)}
      {...(full ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } : {})}
    >
      <HeaderBar
        title={titleNode ?? title}
        meta={
          <>
            {(loading || held) && hasData && (
              <DataSpinner
                label={held ? 'Loading window' : 'Refreshing chart'}
                className="px-2 h-auto w-auto [&>.spinner]:h-3.5 [&>.spinner]:w-3.5"
              />
            )}
            {actions}
            {(!narrow || full) && <ScalePick value={scale} onChange={setScale} />}
            <ExportPick
              filename={(title ?? 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}
              csv={() => exportCsv(series)}
              json={() => JSON.stringify(exportRows(series), null, 2)}
              canvases={() => paneRefs.flatMap((p) => (p?.current?.u ? [p.current.u.ctx.canvas] : []))}
            />
          </>
        }
        actions={
          title && (
            <Tooltip content={full ? 'Close full size' : 'Full size'} side="bottom">
              <ExpandCell
                open={full}
                label={full ? 'Close full size' : 'Full size'}
                onClick={() => {
                  if (full) {
                    closeFull();
                    return;
                  }
                  const url = new URL(location.href);
                  url.searchParams.set('modal', fsKey);
                  // A blocked popup falls back to the in-page sheet rather than doing nothing.
                  if (!openPopout(url.toString(), `btr-metric-${fsKey}`)) setFull(true);
                }}
              />
            </Tooltip>
          )
        }
      />
      {showLegend && (
      <div ref={legendRef} className="flex shrink-0 items-center gap-x-2 min-w-0 px-3 py-1 scroll-x">
          {series.slice(0, LEGEND_MAX).map((s) => {
            const selected = hasMatch && active?.seriesId === s.id;
            return (
              <span
                key={s.id}
                data-series={s.id}
                title={s.tip}
                {...bindings({ key: s.rowKey ?? s.id, seriesId: s.id }, 'legend')}
                style={{
                  color: s.color,
                  opacity: hasMatch && !selected ? 0.5 : 1,
                  ...(s.dashed ? { textDecoration: 'underline dashed', textUnderlineOffset: '2px' } : null),
                }}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-2xs leading-tight rounded-sm transition-opacity focus-visible:outline focus-visible:outline-ring',
                  selected && SERIES_HIGHLIGHT,
                )}
              >
                {s.label}
                <span data-value={s.id} className="font-numeric text-fg-0 min-w-0 max-sm:hidden" />
              </span>
            );
          })}
          {series.length > LEGEND_MAX && (
            <span
              className="shrink-0 whitespace-nowrap text-2xs leading-tight text-fg-2"
              title={series
                .slice(LEGEND_MAX)
                .map((x) => x.label)
                .join(', ')}
            >
              +{series.length - LEGEND_MAX} more
            </span>
          )}
      </div>
      )}
      {note && <div className="shrink-0 px-3 pb-1 text-2xs leading-tight text-fg-2">{note}</div>}
      <ChartShell
        title={title}
        loading={loading && !hasData}
        loadingTitle="Loading chart"
        empty={!hasData && !loading}
        emptyMessage={emptyMessage}
        watermarkBoxStyle={{ paddingRight: 52 }}
        height={height}
        className="flex-1"
      >
        {hasData && (
          <div className="absolute inset-0 flex flex-col">
            {groups.map((g, i) => (
              <Pane
                key={i}
                index={i}
                group={g}
                showTime={showAxis && i === groups.length - 1}
                win={win}
                resetKey={range ? String(range.from) : ''}
                unit={unit}
                scale={scale}
                emphasis={emphasis}
                syncId={syncId}
                gutter={gutter}
                narrow={narrow}
                spans={spans}
                plots={paneRefs}
                onCursor={onCursor}
                onRange={onRange}
              />
            ))}
          </div>
        )}
      </ChartShell>
    </div>
  );
}
