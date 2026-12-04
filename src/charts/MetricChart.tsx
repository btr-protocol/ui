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
import { usePhone } from '../lib/useMedia';
import { PageState } from '../ui/Feedback';
import { Tooltip } from '../ui/FloatingPanel';
import { HeaderBar } from '../ui/Panel';
import { DataSpinner } from '../ui/Spinner';
import { ExpandCell } from '../ui/toolbar';
import { ChartShell } from './ChartShell';
import { ExportPick, ScalePick } from './ChartTools';
import { NO_VIEW, type ScaleMode, type XView, noteXWrite, pctBases, presentColumn, slid, viewX } from './paneX';
import {
  DASH,
  type Interact,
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
  peersOf,
  resetGutter,
  tags,
  timeAxis,
  usePlot,
  useThemeKey,
  valueAxis,
  writeX,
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

/** Each live plot's quiet reset: its view is cleared and the tab window written, with no emit. A peer's mirror runs this. */
const resets = new WeakMap<uPlot, () => void>();

/** Each live plot's last rebased % or log data: a window move keeps every column whose base did not change. */
const rebased = new WeakMap<uPlot, { src: PlotData; scale: ScaleMode; bases: (number | null)[]; cols: (number | null)[][] }>();

/**
 * Writes a % or log view's data for the window [min, max]. A column is rebased only when its base (the first visible
 * value) moved; the others keep their arrays. Nothing is written when every column is the one drawn already.
 */
function writeRebased(u: uPlot, src: PlotData, scale: ScaleMode, min: number, max: number): void {
  const bases = scale === 2 ? pctBases(src, min, max) : src.slice(1).map((): number | null => null);
  const prev = rebased.get(u);
  const same = prev != null && prev.src === src && prev.scale === scale;
  let changed = !same;
  const cols: (number | null)[][] = [Array.from(src[0]!)];
  for (let i = 1; i < src.length; i++) {
    const base = bases[i - 1]!;
    if (same && prev.bases[i - 1] === base) cols.push(prev.cols[i]!);
    else {
      changed = true;
      cols.push(presentColumn(src[i]!, scale, base));
    }
  }
  if (!changed) return;
  rebased.set(u, { src, scale, bases, cols });
  u.setData(cols as PlotData, false);
}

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
  /** The tab's preset window (`range`): a double-click returns to it, never to the zoomed grid. */
  preset: Win;
  /** The tab range the user's zoom belongs to: a new range drops the zoom, a push keeps it. */
  resetKey: string;
  unit?: MetricUnit;
  scale: ScaleMode;
  /** Ids of the series the pointer or a table row is on, one per line ('' : none). The others fade. */
  emphasis: string;
  syncId?: string;
  /** Gutter group: the widest value axis of the group sets every member's width. */
  gutter: string;
  narrow: boolean;
  /** Every pane's autoscale span, keyed `pane|scale`, read by the tick and legend decimals. */
  spans: Map<string, number>;
  /** The mounted panes by index: the export reads their canvases. */
  plots: (RefObject<Plot | null> | undefined)[];
  onCursor: (ms: number | null, user: boolean) => void;
  /** The series under the pointer on this plot (null: none): the hover emphasises it. */
  onPick: (s: MetricSeriesSpec | null) => void;
  onRange: (min: number, max: number) => void;
  onReset?: () => void;
  /** Every pane's gesture check (`active`): a hover is held while any of them runs. */
  busy: Set<() => boolean>;
  /** A gesture of this pane has settled: the held hover is emitted. */
  onGestureEnd: () => void;
}

/** The value-axis series whose drawn point at bucket `idx` lies nearest the pointer, within a few px; null when none does. */
const PICK_PX = 12;
function nearestSeries(u: uPlot, idx: number, cols: PaneColumn[]): MetricSeriesSpec | null {
  const y = u.cursor.top;
  if (y == null || y < 0) return null;
  let best: MetricSeriesSpec | null = null;
  let dist = PICK_PX;
  cols.forEach((c, k) => {
    const v = (u.data[k + 1] as (number | null)[] | undefined)?.[idx];
    if (c.scale !== 'y' || c.neg || v == null) return;
    const d = Math.abs(u.valToPos(v, 'y') - y);
    if (d < dist) {
      dist = d;
      best = c.spec;
    }
  });
  return best;
}

/** One pane: a uPlot of its series. Rebuilt on a shape change, pushed on a data change, never rescaled by one. */
function Pane(props: PaneProps) {
  const host = useRef<HTMLDivElement>(null);
  const L = useRef(props);
  L.current = props;
  // The user's view of x, kept per tab range (`key`). A peer's mirrored zoom counts too.
  const view = useRef<{ key: string; v: XView }>({ key: '', v: NO_VIEW });
  // The specs of each scale, filtered once per `specs` array (a new array is a new data version).
  const byKey = useRef<{ specs: MetricSeriesSpec[]; keys: Map<string, MetricSeriesSpec[]> } | null>(null);
  // Set while we write x ourselves: any other x write is the user's (or a peer's mirror).
  const writing = useRef(false);
  /** The live gesture plugin: a window or unit change rearms its y pin. */
  const gesture = useRef<Interact | null>(null);
  const theme = useThemeKey();
  // Unchanged points keep their array, so a push that carries nothing new reaches neither setData nor apply.
  const dataRef = useRef(props.group.data);
  if (!sameData(dataRef.current, props.group.data)) dataRef.current = props.group.data;
  const data = dataRef.current;
  // The window end moves with the clock: it is keyed to the minute, and only applied while untouched.
  const at = `${props.resetKey}|${props.win ? `${props.win.from}:${Math.floor(props.win.to / 60_000)}` : ''}`;

  /**
   * The value rule of one scale over the visible window: the range fn of uPlot, run on every x write.
   * Records the span the tick and legend decimals read.
   */
  const fitKey = (lo: number, hi: number, key: string): Range => {
    const q = L.current;
    let c = byKey.current;
    if (!c || c.specs !== q.group.specs) byKey.current = c = { specs: q.group.specs, keys: new Map() };
    let specs = c.keys.get(key);
    if (!specs) c.keys.set(key, (specs = q.group.specs.filter((s) => plotScale(s) === key)));
    const r = fitRange(lo, hi, scaleRule(specs, q.group.pane, key, q.scale === 1 || q.group.pane.log === true));
    q.spans.set(`${q.index}|${key}`, r.max - r.min);
    return r;
  };

  /** Writes x (ours, not the user's view) through the plot's own path. */
  const setX = (u: uPlot, r: Range) => {
    writing.current = true;
    try {
      writeX(u, r.min, r.max);
    } finally {
      writing.current = false;
    }
  };

  /**
   * Puts x on the user's view or the tab window. A push re-runs the same write, so y re-fits and % rebases.
   * `skipSame`: after a data push the swap already wrote x, so an identical window is not written again.
   */
  const apply = (u: uPlot, skipSame = false) => {
    const p = L.current;
    if (p.resetKey !== view.current.key) {
      view.current = { key: p.resetKey, v: NO_VIEW };
      resetGutter(p.gutter);
      gesture.current?.rearm();
    }
    const r = viewX(view.current.v, p.win, u.data[0] as ArrayLike<number>);
    if (!r) return;
    if (skipSame && u.scales.x.min === r.min && u.scales.x.max === r.max) return;
    setX(u, r);
  };

  /** The tab's preset window of x (the data extent without one): what a double-click returns to. */
  const presetX = (u: uPlot) => viewX(NO_VIEW, L.current.preset, u.data[0] as ArrayLike<number>);

  const build = (): PlotOptions => {
    const p = L.current;
    const { pane, specs, cols } = p.group;
    const fmtKind = p.scale === 2 ? 'pct' : (pane.format ?? 'usd');
    // Read at each call: a unit switch relabels the axis and the tags without a rebuild.
    const fmt = (v: number) => {
      const q = L.current;
      const t = trimZeros(fmtIn(fmtKind, q.spans.get(`${q.index}|y`), q.unit)(v));
      return q.narrow ? t.replace(/bps$/, 'bp') : t;
    };
    const owners = overlayTagOwners(specs);
    const last: { idx: number; color: string }[] = [];
    // Read at each draw: a new emphasis only repaints.
    const dimmed = (id: string) => {
      const e = L.current.emphasis;
      return e !== '' && !e.split('\n').includes(id);
    };
    const series: uPlot.Series[] = cols.map((c, i) => {
      const s = c.spec;
      // A per-bucket bar has no level to project: only level series carry a last-value tag (a flow area sets `tag: false`).
      const tagged = s.type !== 'histogram' && s.tag !== false;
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
        return { ...common, paths: barsPath(), stroke: bar, fill: bar };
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
    // The value chips of one bucket: every series on the drawn value axis, in its colour. A hidden or left scale has no
    // axis to read it on, so it gets none. A % view prints the plotted percent; any other view the series' own figure.
    const bucketChips = (u: uPlot, idx: number) => {
      const q = L.current;
      const t = (u.data[0] as ArrayLike<number>)[idx]! * 1000;
      const seen = new Set<string>();
      const out: { value: number; text: string; color: string }[] = [];
      cols.forEach((c, k) => {
        const v = (u.data[k + 1] as (number | null)[] | undefined)?.[idx];
        if (c.scale !== 'y' || v == null || seen.has(c.spec.id)) return;
        seen.add(c.spec.id);
        const own = q.scale === 2 ? null : ownValueAt(c.spec, t);
        out.push({ value: v, text: fmt(own ?? v), color: c.spec.color });
      });
      return out;
    };
    const it = (gesture.current = interact({
      onUserRange: (u, min, max) => {
        if (L.current.syncId) mirrorRange(L.current.syncId, u, min, max);
        L.current.onRange(min, max);
      },
      // A double-click returns to the tab's preset window (never the zoomed grid) and drops the user's view; the tab
      // drops its zoom view too. The peers reset quietly: no emit, their own view cleared and the preset written.
      fit: presetX,
      onReset: (u) => {
        view.current.v = NO_VIEW;
        L.current.onReset?.();
        if (L.current.syncId) for (const p of peersOf(L.current.syncId, u)) resets.get(p)?.();
      },
      // A % view is a relative scale: no y pin (drag or axis rescale) there.
      panY: p.scale === 2 ? 'off' : true,
      onGestureEnd: () => L.current.onGestureEnd(),
      // A % view is relative to the first visible value, so it rebases on every x write, before y ranges.
      onX: (u, min, max) => {
        const q = L.current;
        if (q.scale !== 0) writeRebased(u, q.group.data, q.scale, min, max);
      },
    }));
    const distr = pane.log || p.scale === 1 ? 3 : 1;
    const scales: Record<string, uPlot.Scale> = { x: { time: true } };
    for (const key of new Set(['y', ...cols.map((c) => c.scale)])) scales[key] = { distr, range: it.range(fitKey) };
    const hasRight = cols.some((c) => c.scale === 'y');
    const yAxis = valueAxis(fmt, 1, 'y', p.gutter, distr === 3);
    // A pane with no right-hand series keeps its gutter (blank, no ticks or border), so every pane of the group plots at one x.
    const gutterOnly: uPlot.Axis = { ...yAxis, values: (_u, splits) => splits.map(() => ''), ticks: { ...yAxis.ticks, show: false }, border: { show: false } };
    return {
      ...baseOptions(),
      cursor: { ...baseOptions().cursor, ...(props.syncId ? { sync: cursorSync(props.syncId) } : {}) },
      scales,
      axes: [paneTimeAxis(L.current.showTime), hasRight ? yAxis : gutterOnly],
      series: [{}, ...series],
      plugins: [it.plugin, tags({ fmt, last, scale: 'y', timeChip: L.current.showTime, bucket: bucketChips })],
      hooks: {
        ready: [
          (u: uPlot) => {
            resets.set(u, () => {
              view.current.v = NO_VIEW;
              const r = presetX(u);
              if (r) setX(u, r);
            });
            apply(u);
          },
        ],
        setScale: [
          (u: uPlot, key: string) => {
            if (key !== 'x') return;
            // Any x write we did not make is the user's gesture or a peer's mirror: it becomes the view to keep.
            view.current.v = noteXWrite(view.current.v, u.status === 1, writing.current, { min: u.scales.x.min!, max: u.scales.x.max! });
          },
        ],
        setCursor: [
          (u: uPlot) => {
            const i = u.cursor.idx;
            const on = i != null && i >= 0;
            L.current.onCursor(on ? (u.data[0] as ArrayLike<number>)[i]! * 1000 : null, !synthetic);
            // Only the plot under the pointer picks: a synced peer's cursor is another plot's position.
            L.current.onPick(on && u.over.matches(':hover') ? nearestSeries(u, i, cols) : null);
          },
        ],
      },
    };
  };

  const shape = useMemo(
    () => `${theme}|${props.narrow}|${props.showTime}|${props.syncId ?? ''}|${props.scale}|${JSON.stringify(props.group.pane)}|${seriesShape(props.group.specs)}`,
    [theme, props.narrow, props.showTime, props.syncId, props.scale, props.group.pane, props.group.specs],
  );
  const plot = usePlot(host, build, data, shape);

  // Runs after usePlot's data push, which already wrote x: an identical window is not written twice.
  useLayoutEffect(() => {
    const u = plot.current?.u;
    if (u) apply(u, true);
  }, [data, at]);

  useLayoutEffect(() => {
    const check = () => gesture.current?.active() ?? false;
    props.busy.add(check);
    return () => {
      props.busy.delete(check);
    };
  }, [props.busy]);

  useLayoutEffect(() => {
    plot.current?.u?.redraw(false);
  }, [props.emphasis]);

  // A unit switch rescales every value: a y pin from the old unit would leave the plot, so it is dropped (rearm
  // re-runs the range fns; the axis and tags read the unit at draw).
  useLayoutEffect(() => {
    gesture.current?.rearm();
  }, [props.unit]);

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
  /** A double-click reset: the chart returns to `range` and drops its zoom. The tab drops its zoom view (refetches the preset grain). */
  onReset?: () => void;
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

/** Equal arrays of primitives or `{t, v}` points (a tab rebuilds both on every render). */
function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as { t?: unknown; v?: unknown } | null;
    const y = b[i] as { t?: unknown; v?: unknown } | null;
    if (x === y) continue;
    if (!x || !y || typeof x !== 'object' || x.t !== y.t || x.v !== y.v) return false;
  }
  return true;
}

function sameSpec(a: MetricSeriesSpec, b: MetricSeriesSpec): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof MetricSeriesSpec)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => {
    const x = a[k];
    const y = b[k];
    return x === y || (Array.isArray(x) && Array.isArray(y) && sameItems(x, y));
  });
}

/** The previous `series` while its content is unchanged: a parent re-render (a hover moving a table
 *  beside the chart) rebuilds spec objects and point arrays, which would re-run the pane tables. */
function useStableSeries(series: MetricSeriesSpec[]): MetricSeriesSpec[] {
  const ref = useRef(series);
  const prev = ref.current;
  if (prev !== series && (prev.length !== series.length || !series.every((s, i) => sameSpec(prev[i]!, s)))) {
    ref.current = series;
  }
  return ref.current;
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
  onReset,
  unit,
  held = false,
  note,
  hideLegend = false,
  onColors,
  className,
}: MetricChartProps) {
  const narrow = usePhone();
  const gutter = useMemo(() => syncId ?? `chart-${++chartSeq}`, [syncId]);
  const { active, setActive, bindings } = useSeriesHover();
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
  // The tab range's epoch: a new preset or custom range bumps it (the panes drop the zoom and the y pin); the clock
  // sliding the same window forward does not, so a y-axis rescale survives the minute tick.
  const epoch = useRef<{ r: Win; n: number }>({ r: range ?? null, n: 0 });
  if ((range ?? null) !== epoch.current.r) epoch.current = { r: range ?? null, n: epoch.current.n + (slid(epoch.current.r, range ?? null) ? 0 : 1) };
  const count = Math.max(1, panes.length, ...series.map((s) => (s.pane ?? 0) + 1));
  const paneKey = JSON.stringify(panes);
  const stable = useStableSeries(series);
  const shown = useMemo(() => inUnit(stable, panes, unit), [stable, paneKey, unit]);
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
    () => stable.some((s) => s.points.some((p) => p.v != null && Number.isFinite(p.v))),
    [stable],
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
  // Every pane's gesture check, and the hover a gesture holds back until it settles.
  const busy = useRef(new Set<() => boolean>()).current;
  const hoverHeld = useRef(false);
  const legendRaf = useRef<number | null>(null);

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
  // One legend paint per frame for the whole group, whatever the number of panes or moves in it.
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const paintSoon = () => {
    legendRaf.current ??= requestAnimationFrame(() => {
      legendRaf.current = null;
      paintRef.current(hover.current);
    });
  };
  useEffect(
    () => () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
      if (legendRaf.current != null) cancelAnimationFrame(legendRaf.current);
    },
    [],
  );

  const emitHover = (ms: number | null) => {
    pending.current = ms;
    raf.current ??= requestAnimationFrame(() => {
      raf.current = null;
      onHoverRef.current?.(pending.current);
    });
  };
  const hoverBusy = () => {
    for (const check of busy) if (check()) return true;
    return false;
  };
  // A table row's synthetic crosshair repaints the legend but is not a hover: it never reaches the tables.
  // While a gesture runs, the hover is held and emitted once when the gesture settles, so the tabs do not re-render per move.
  const onCursor = (ms: number | null, user: boolean) => {
    hover.current = ms;
    paintSoon();
    if (!user || !onHoverRef.current) return;
    if (hoverBusy()) {
      hoverHeld.current = true;
      return;
    }
    emitHover(ms);
  };
  const onGestureEnd = () => {
    if (!hoverHeld.current || hoverBusy()) return;
    hoverHeld.current = false;
    emitHover(hover.current);
  };

  const onPick = (s: MetricSeriesSpec | null) => setActive(s ? { key: s.rowKey ?? s.id, seriesId: s.id } : null, 'plot');

  const onRange = (min: number, max: number) => {
    const emit = onViewportRef.current;
    if (!emit) return;
    emit(Math.floor(min / 60) * 60_000, Math.ceil(max / 60) * 60_000);
  };

  // A hover names a series by id (a legend entry) or only by its row key (a table row): the row key is the series' rowKey.
  const matches = (s: MetricSeriesSpec) => (active?.seriesId ? active.seriesId === s.id : active?.key === (s.rowKey ?? s.id));
  const hasMatch = active != null && series.some(matches);
  const emphasis = hasMatch ? series.filter(matches).map((s) => s.id).join('\n') : '';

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
            const selected = hasMatch && matches(s);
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
                preset={range ?? null}
                resetKey={range ? String(epoch.current.n) : ''}
                unit={unit}
                scale={scale}
                emphasis={emphasis}
                syncId={syncId}
                gutter={gutter}
                narrow={narrow}
                spans={spans}
                plots={paneRefs}
                onCursor={onCursor}
                onPick={onPick}
                onRange={onRange}
                onReset={onReset}
                busy={busy}
                onGestureEnd={onGestureEnd}
              />
            ))}
          </div>
        )}
      </ChartShell>
    </div>
  );
}
