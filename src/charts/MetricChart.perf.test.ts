/**
 * Hover cost over a synced group, counted: 8 plots, 1000 pointer moves. uPlot's sync moves every plot's cursor, so
 * every plot's setCursor hook runs per move; only the plot under the pointer may emit, the group shares one frame,
 * and no pointer step reads layout.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { type MetricSeriesSpec, paneCursor, sameChartProps, seriesStabiliser } from './MetricChart';
import { hoverTimeSignal } from './SeriesHover';
import { groupFrame, interact, tags } from './uplot';

let frames: (() => void)[] = [];
let rafCalls = 0;
const realRaf = globalThis.requestAnimationFrame;
const realCaf = globalThis.cancelAnimationFrame;
beforeAll(() => {
  globalThis.requestAnimationFrame = ((cb: () => void) => {
    rafCalls++;
    return frames.push(cb);
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
});
afterAll(() => {
  globalThis.requestAnimationFrame = realRaf;
  globalThis.cancelAnimationFrame = realCaf;
});
const flush = () => {
  const run = frames;
  frames = [];
  for (const f of run) f();
};

type L = Map<string, (e: unknown) => void>;
let rectReads = 0;
const el = (ls: L) => ({
  style: {} as Record<string, string>,
  addEventListener: (t: string, fn: (e: unknown) => void) => ls.set(t, fn),
  removeEventListener: () => {},
  setPointerCapture: () => {},
  getBoundingClientRect: () => {
    rectReads++;
    return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
  },
});

describe('hover over 8 synced plots', () => {
  test('1000 moves: one emit per move, one frame per move for the whole group, no layout read', () => {
    const N = 8;
    const MOVES = 1000;
    const KEY = 'perf-group';
    const xs = Array.from({ length: 200 }, (_, i) => i * 60);
    let emits = 0;
    let paints = 0;
    let picks = 0;
    const plots = Array.from({ length: N }, (_, k) => {
      const overL: L = new Map();
      const rootL: L = new Map();
      const u = {
        over: el(overL),
        root: el(rootL),
        // uPlot's own cached over box: measured by uPlot on mouseenter, dropped on scroll/resize.
        rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
        axes: [{ scale: 'x', side: 2 }, { scale: 'y', side: 1 }],
        scales: { x: { min: 0, max: 12_000 }, y: { min: 0, max: 1 } },
        cursor: { idx: null as number | null, top: 50, left: 0, sync: { key: KEY } },
        data: [xs],
        batch: (fn: () => void) => fn(),
        setScale: () => {},
      };
      const asU = u as unknown as uPlot;
      (tags({ fmt: String }).hooks!.init as (u: uPlot) => void)(asU);
      const it = interact({ panY: true });
      (it.plugin.hooks!.ready as unknown as (u: uPlot) => void)(asU);
      // One chart per plot, as on the Risk tab: its own legend paint, emit and pick tasks in the group frame.
      const paint = () => paints++;
      const emit = () => {
        emits++;
        hoverTimeSignal(KEY).value = pending;
      };
      let pending: number | null = null;
      const pick = () => picks++;
      const hook = paneCursor({
        legend: () => groupFrame(KEY, paint),
        emit: (ms) => {
          pending = ms;
          groupFrame(KEY, emit);
        },
        pick: () => groupFrame(KEY, pick),
      });
      return { u, asU, hook, overL, rootL, k };
    });
    let cellRenders = 0;
    const stop = hoverTimeSignal(KEY).subscribe(() => cellRenders++);
    cellRenders = 0;

    const target = plots[3]!;
    target.overL.get('pointerenter')!({ pointerType: 'mouse' });
    rafCalls = 0;
    for (let m = 0; m < MOVES; m++) {
      const ev = { clientX: 10 + (m % 80), clientY: 50, pointerId: 1, pointerType: 'mouse', button: 0 };
      target.overL.get('pointermove')!(ev);
      target.rootL.get('pointermove')!(ev);
      // uPlot sync: every member's cursor moves to the bucket, and each fires setCursor.
      for (const p of plots) {
        p.u.cursor.idx = m % xs.length;
        p.hook(p.asU);
      }
      flush();
    }
    stop();
    expect(emits).toBe(MOVES);
    expect(picks).toBe(MOVES);
    expect(paints).toBe(MOVES * N);
    expect(rafCalls).toBe(MOVES);
    expect(rectReads).toBe(0);
    // Each move lands on a new bucket: one hover-time change, one cell render.
    expect(cellRenders).toBe(MOVES);

    // Leaving emits one null from the plot that had the pointer, and nothing from its peers.
    target.overL.get('pointerleave')!({ pointerType: 'mouse' });
    for (const p of plots) {
      p.u.cursor.idx = null;
      p.hook(p.asU);
    }
    flush();
    expect(emits).toBe(MOVES + 1);
    expect(hoverTimeSignal(KEY).value).toBeNull();
  });
});

describe('series identity', () => {
  const spec = (vs: number[]): MetricSeriesSpec => {
    const points = vs.map((v, i) => ({ t: i, v }));
    return { id: 'a', label: 'A', type: 'line', color: '#fff', points };
  };
  /** A spec whose point reads are counted: the deep compare's cost. */
  const counted = (vs: number[], hits: { n: number }): MetricSeriesSpec => {
    const s = spec(vs);
    s.points = s.points.map((p) => ({
      get t() {
        hits.n++;
        return p.t;
      },
      v: p.v,
    }));
    return s;
  };

  test('equal content keeps the first identity; the same input again returns with no compare', () => {
    const stable = seriesStabiliser();
    const a = [spec([1, 2, 3])];
    expect(stable(a)).toBe(a);
    const hits = { n: 0 };
    const b = [counted([1, 2, 3], hits)];
    expect(stable(b)).toBe(a);
    const once = hits.n;
    expect(once).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) expect(stable(b)).toBe(a);
    expect(hits.n).toBe(once);
    const c = [spec([1, 2, 4])];
    expect(stable(c)).toBe(c);
  });

  test('the memo test: equal series, panes and windows are equal props; a new callback is not', () => {
    const cb = () => {};
    const base = { series: [spec([1])], panes: [{}], range: { from: 1, to: 2 }, onHoverTime: cb };
    expect(sameChartProps(base, { series: [spec([1])], panes: [{}], range: { from: 1, to: 2 }, onHoverTime: cb })).toBe(true);
    expect(sameChartProps(base, { ...base, series: [spec([2])] })).toBe(false);
    expect(sameChartProps(base, { ...base, range: { from: 1, to: 3 } })).toBe(false);
    expect(sameChartProps(base, { ...base, onHoverTime: () => {} })).toBe(false);
    expect(sameChartProps(base, { ...base, title: 'x' })).toBe(false);
  });
});
