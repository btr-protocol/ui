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
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { cn } from '../lib/cn';
import { useModalRoute } from '../lib/modalRoute';
import { openPopout } from '../lib/popout';
import { useTheme } from '../lib/theme';
import { usePhone } from '../lib/useMedia';
import { PageState } from '../ui/Feedback';
import { ExportButton } from '../ui/ExportButton';
import { Tooltip } from '../ui/FloatingPanel';
import { HeaderBar } from '../ui/Panel';
import { DataSpinner } from '../ui/Spinner';
import { ExpandCell } from '../ui/toolbar';
import { ChartShell } from './ChartShell';
import {
  DASH,
  type Plot,
  type PlotData,
  type PlotOptions,
  baseOptions,
  barsPath,
  cursorSync,
  fadeFill,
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
  type PaneColumn,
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

/** Points every plot of the group `id` at the bucket holding `tMs` (null: off the plots). */
export function highlightSyncTime(id: string, tMs: number | null): void {
  const sec = tMs == null ? null : Math.floor(tMs / 1000);
  for (const ref of members.get(id) ?? []) {
    const u = ref.current?.u;
    if (!u) continue;
    if (sec == null) u.setCursor({ left: -10, top: -10 });
    else u.setCursor({ left: u.valToPos(sec, 'x'), top: u.over.clientHeight / 2 });
  }
}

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

interface PaneProps {
  index: number;
  group: { specs: MetricSeriesSpec[]; pane: MetricPaneSpec; cols: PaneColumn[]; data: PlotData };
  showTime: boolean;
  win: Win;
  syncId?: string;
  /** Gutter group: the widest value axis of the group sets every member's width. */
  gutter: string;
  narrow: boolean;
  /** Every pane's autoscale span, keyed `pane|scale`, read by the tick and legend decimals. */
  spans: Map<string, number>;
  onCursor: (ms: number | null) => void;
  onRange: (min: number, max: number) => void;
}

/** One pane: a uPlot of its series. Rebuilt on a shape change, pushed on a data change, never rescaled by one. */
function Pane(props: PaneProps) {
  const host = useRef<HTMLDivElement>(null);
  const L = useRef(props);
  L.current = props;
  const ctl = useRef<{ rearm(): void } | null>(null);
  // The window last applied, and whether the user has moved x since (a gesture keeps its view across pushes).
  const applied = useRef({ win: '', touched: false });
  const { theme } = useTheme();
  const winKey = props.win ? `${props.win.from}:${props.win.to}` : '';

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

  /** Puts x on the window (or on the data when there is none and the user has not moved it), then fits y. */
  const apply = (u: uPlot) => {
    const p = L.current;
    const key = p.win ? `${p.win.from}:${p.win.to}` : '';
    if (key !== applied.current.win) {
      applied.current = { win: key, touched: false };
      resetGutter(p.gutter);
      if (p.win) u.setScale('x', { min: p.win.from / 1000, max: p.win.to / 1000 });
    }
    const xs = u.data[0] as ArrayLike<number>;
    if (!p.win && !applied.current.touched && xs.length > 1)
      u.setScale('x', { min: xs[0]!, max: xs[xs.length - 1]! });
    fit(u);
  };

  const build = (): PlotOptions => {
    const p = L.current;
    const { pane, specs, cols } = p.group;
    const fmtKind = pane.format ?? 'usd';
    const fmt = (v: number) => {
      const t = trimZeros(formatter(fmtKind, p.spans.get(`${p.index}|y`))(v));
      return p.narrow ? t.replace(/ bps$/, 'bp') : t;
    };
    const owners = overlayTagOwners(specs);
    const last: { idx: number; color: string }[] = [];
    const series: uPlot.Series[] = cols.map((c, i) => {
      const s = c.spec;
      const tagged = !(s.overlay && s.type === 'histogram') && s.tag !== false;
      const owner = owners.get(scaleKeyOf(s));
      if (!c.neg && tagged && (owner == null || owner === s.id) && !p.narrow && !s.stack && !s.extent && c.scale === 'y')
        last.push({ idx: i + 1, color: s.color });
      const common = { label: s.label, scale: c.scale, show: true, spanGaps: false, points: { show: false } };
      if (s.type === 'histogram')
        return { ...common, paths: barsPath([0.6, 100]), stroke: c.neg ? s.negColor : barColorOf(s), fill: c.neg ? s.negColor : barColorOf(s) };
      const dash = s.dashed ? DASH : undefined;
      if (s.type === 'area')
        return { ...common, stroke: strokeOf(s), width: 2, dash, fill: fadeFill(s.color, s.stack ? 1 : 0.28, s.stack ? 1 : 0.02) };
      return { ...common, stroke: strokeOf(s), width: 2, dash };
    });
    const scales: Record<string, uPlot.Scale> = { x: { time: true }, y: { distr: pane.log ? 3 : 1 } };
    for (const c of cols) scales[c.scale] ??= { distr: 1 };
    const it = interact({
      onUserRange: (u, min, max) => {
        applied.current.touched = true;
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
      axes: [timeAxis(L.current.showTime), { ...valueAxis(fmt, 1, 'y', p.gutter), show: hasRight }],
      series: [{}, ...series],
      plugins: [it.plugin, tags({ fmt, last, scale: 'y', crosshair: L.current.showTime })],
      hooks: {
        ready: [(u: uPlot) => apply(u)],
        setScale: [(u: uPlot, key: string) => key === 'x' && fit(u)],
        setCursor: [
          (u: uPlot) => {
            const i = u.cursor.idx;
            L.current.onCursor(i == null || i < 0 ? null : (u.data[0] as ArrayLike<number>)[i]! * 1000);
          },
        ],
      },
    };
  };

  const shape = `${theme}|${props.narrow}|${props.showTime}|${props.syncId ?? ''}|${JSON.stringify(props.group.pane)}|${seriesShape(props.group.specs)}`;
  const plot = usePlot(host, build, props.group.data, shape);

  useLayoutEffect(() => {
    const u = plot.current?.u;
    if (u) apply(u);
  }, [props.group.data, winKey]);

  useLayoutEffect(() => joinGutter(props.gutter, () => plot.current?.redraw()), [props.gutter]);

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
      className="relative min-h-0 min-w-0"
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
  className,
}: MetricChartProps) {
  const narrow = usePhone();
  const gutter = useMemo(() => syncId ?? `chart-${++chartSeq}`, [syncId]);
  const { active, bindings } = useSeriesHover();
  const fsKey = id ?? (title ? chartKey(title) : '\0');
  const [full, setFull] = useModalRoute(fsKey);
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
  const groups = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const specs = series.filter((s) => (s.pane ?? 0) === i);
        const pane = panes[i] ?? {};
        const { cols, data } = paneTable(specs, pane);
        return { specs, pane, cols, data };
      }),
    [series, paneKey, count],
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
  const raf = useRef<number | null>(null);
  const pending = useRef<number | null>(null);

  const paint = (ms: number | null) => {
    const el = legendRef.current;
    if (!el) return;
    const at = latestActiveTime(series);
    const nodes = legendValueNodes(el);
    for (const s of series) {
      const node = nodes.get(s.id);
      if (!node) continue;
      const raw = ms != null ? ownValueAt(s, ms) : restingValue(s, at);
      const pane = panes[s.pane ?? 0] ?? {};
      const fmtKind = s.format ?? (s.scale === 'left' ? pane.leftFormat : pane.format) ?? pane.format ?? 'usd';
      const span = spans.get(`${s.pane ?? 0}|${plotScale(s)}`);
      node.textContent = legendReadout(raw, (v) => trimZeros(formatter(fmtKind, span)(v)));
      const entry = node.parentElement;
      if (entry && s.detail) {
        const d = ms != null ? s.detail(ms) : null;
        if (d) entry.title = d;
        else entry.removeAttribute('title');
      }
    }
  };
  useEffect(() => paint(hover.current), [series, paneKey]);
  useEffect(
    () => () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
    },
    [],
  );

  const onCursor = (ms: number | null) => {
    hover.current = ms;
    paint(ms);
    if (!onHoverRef.current) return;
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

  if (error) {
    return (
      <div className={cn('relative min-h-0 h-full flex items-center justify-center', className)}>
        <PageState kind="error" message={error} />
      </div>
    );
  }

  return (
    <div
      className={cn('flex flex-col min-h-0 h-full', full && 'fixed inset-0 z-fullscreen bg-bg-1', className)}
      {...(full ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } : {})}
    >
      <HeaderBar
        title={titleNode ?? title}
        meta={
          <>
            {loading && hasData && (
              <DataSpinner
                label="Refreshing chart"
                className="px-2 h-auto w-auto [&>.spinner]:h-3.5 [&>.spinner]:w-3.5"
              />
            )}
            {actions}
            <ExportButton
              label="CSV"
              filename={(title ?? 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}
              build={() => exportCsv(series)}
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
                syncId={syncId}
                gutter={gutter}
                narrow={narrow}
                spans={spans}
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
