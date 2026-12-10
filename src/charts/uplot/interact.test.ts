import { describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { type MetricPaneSpec, type MetricSeriesSpec, fitRange, scaleRule } from '../metricChartMath';
import { axisScale, axisWheel, createRangeGate, interact, keepX, writeX, writeXIfChanged } from './interact';

type Fake = {
  scales: Record<string, { min: number | null; max: number | null }>;
  writes: string[];
  batch(fn: () => void): void;
  setScale(key: string, r: { min: number; max: number }): void;
};

/** A stand-in for a uPlot: the scales it holds and every x write it receives. */
function fake(): Fake {
  const f: Fake = {
    scales: { x: { min: 0, max: 10 }, y: { min: 3, max: 4 }, 'h:a': { min: 0, max: 1 } },
    writes: [],
    batch: (fn) => fn(),
    setScale(key, r) {
      f.writes.push(`${key}:${r.min}-${r.max}`);
      f.scales[key] = { min: r.min, max: r.max };
    },
  };
  return f;
}
const asU = (f: Fake) => f as unknown as uPlot;

const area = (vs: number[]): MetricSeriesSpec => ({
  id: 'a',
  label: 'A',
  type: 'area',
  color: '#ffffff',
  points: vs.map((v, i) => ({ t: i * 60_000, v })),
});
const line = (vs: number[]): MetricSeriesSpec => ({ ...area(vs), type: 'line' });
const pane: MetricPaneSpec = {};

describe('value range fns', () => {
  test('a non-negative area opens at zero over the visible extent', () => {
    const rule = (lo: number, hi: number, key: string) => fitRange(lo, hi, scaleRule([area([10, 20])], pane, key));
    const fn = interact().range(rule);
    const [min, max] = fn(asU(fake()), 10, 20, 'y');
    expect(min).toBeCloseTo(0 - 20 * 0.02, 9);
    expect(max).toBeCloseTo(20 + 20 * 0.12, 9);
  });

  test('zero-centred opens symmetric around zero', () => {
    const rule = (lo: number, hi: number, key: string) => fitRange(lo, hi, scaleRule([line([-4, 1])], { zeroCentred: true }, key));
    const [min, max] = interact().range(rule)(asU(fake()), -4, 1, 'y');
    expect(min).toBeCloseTo(-(max ?? Number.NaN), 9);
  });

  test('bounds clamp the value window, on the y scale only', () => {
    const bounded = { bounds: [-10, 10] as [number, number] };
    const rule = (lo: number, hi: number, key: string) => fitRange(lo, hi, scaleRule([line([-83, 5])], bounded, key));
    const fn = interact().range(rule);
    const [, max] = fn(asU(fake()), -83, 5, 'y');
    expect(max).toBeLessThanOrEqual(10);
    const [, hiOverlay] = fn(asU(fake()), -83, 5, 'h:a');
    expect(hiOverlay).toBeGreaterThan(5);
  });

  test('no visible value keeps the scale window', () => {
    expect(interact().range(() => ({ min: 0, max: 1 }))(asU(fake()), null as unknown as number, null as unknown as number, 'y')).toEqual([3, 4]);
  });

  test('a pin holds the y window until rearm, and only on the y scale', () => {
    const it = interact();
    const fn = it.range(() => ({ min: 0, max: 1 }));
    const u = asU(fake());
    it.pin({ min: 5, max: 9 });
    expect(fn(u, 1, 2, 'y')).toEqual([5, 9]);
    expect(fn(u, 1, 2, 'h:a')).toEqual([0, 1]);
    it.rearm();
    expect(fn(u, 1, 2, 'y')).toEqual([0, 1]);
  });
});

describe('writeX', () => {
  test('before the plot is initialised it writes the scale directly', () => {
    const f = fake();
    writeX(asU(f), 1, 2);
    expect(f.writes).toEqual(['x:1-2']);
  });

  test('after init every x write runs the rebase first, in the same batch', () => {
    const order: string[] = [];
    const it = interact({ onX: (_u, min, max) => order.push(`rebase ${min}-${max}`) });
    const f = fake();
    (it.plugin.hooks!.init as unknown as (u: uPlot) => void)(asU(f));
    writeX(asU(f), 1, 2);
    expect(order).toEqual(['rebase 1-2']);
    expect(f.writes).toEqual(['x:1-2']);
  });
});

describe('keepX', () => {
  test('a data swap keeps the current window', () => {
    expect(keepX({ min: 2, max: 5 }, [0, 1, 2, 3])).toEqual({ min: 2, max: 5 });
  });

  test('a fit replaces the window', () => {
    expect(keepX({ min: 2, max: 5 }, [0, 1, 2, 3], { min: 7, max: 9 })).toEqual({ min: 7, max: 9 });
  });

  test('with no window yet it takes the data extent, or nothing with a single point', () => {
    expect(keepX({ min: null, max: null }, [0, 10, 20])).toEqual({ min: 0, max: 20 });
    expect(keepX({ min: null, max: null }, [0])).toBeNull();
  });
});

describe('user-range emit gate', () => {
  test('a gesture range is emitted, once per distinct window', () => {
    const seen: string[] = [];
    const gate = createRangeGate((min, max) => seen.push(`${min}-${max}`));
    gate.user(10, 20);
    gate.user(10, 20);
    gate.user(11, 20);
    expect(seen).toEqual(['10-20', '11-20']);
  });
});

describe('writeXIfChanged', () => {
  test('an identical window writes nothing, a moved one writes', () => {
    const f = fake();
    writeXIfChanged(asU(f), 0, 10);
    expect(f.writes).toEqual([]);
    writeXIfChanged(asU(f), 1, 10);
    expect(f.writes).toEqual(['x:1-10']);
  });
});

describe('frame-coalesced gestures', () => {
  test('wheel steps in one frame write once, and the end hook fires once the frame settles', () => {
    const frames: (() => void)[] = [];
    const realRaf = globalThis.requestAnimationFrame;
    const realCaf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: () => void) => frames.push(cb)) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
    try {
      const listeners = new Map<string, (e: unknown) => void>();
      const el = {
        style: {} as Record<string, string>,
        addEventListener: (t: string, fn: (e: unknown) => void) => listeners.set(t, fn),
        removeEventListener: () => {},
        setPointerCapture: () => {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }),
      };
      const f = fake() as Fake & { over: unknown; root: unknown; rect: unknown };
      f.over = el;
      f.rect = el.getBoundingClientRect();
      f.root = { ...el, addEventListener: () => {} };
      const ends: number[] = [];
      const it = interact({ minSpan: 1, onGestureEnd: () => ends.push(1) });
      (it.plugin.hooks!.ready as unknown as (u: uPlot) => void)(asU(f));
      const wheel = listeners.get('wheel')!;
      for (let i = 0; i < 3; i++) wheel({ deltaX: 0, deltaY: 100, clientX: 50, preventDefault: () => {} });
      expect(frames.length).toBe(1);
      expect(f.writes).toEqual([]);
      expect(it.active()).toBe(true);
      frames[0]!();
      expect(f.writes.length).toBe(1);
      const span = f.scales.x!.max! - f.scales.x!.min!;
      expect(span).toBeCloseTo(10 * Math.exp(0.0015 * 300), 6);
      expect(it.active()).toBe(false);
      expect(ends).toEqual([1]);
    } finally {
      globalThis.requestAnimationFrame = realRaf;
      globalThis.cancelAnimationFrame = realCaf;
    }
  });
});

describe('value-axis rescale (TradingView price-scale rule)', () => {
  // A 201px plot: pad = 0.2 * 200 = 40px. Pressed 100px above the bottom.
  const press = { lo: 3, hi: 5, log: false, from: 100, h: 201 };

  test('no move keeps the window; up stretches (narrows around the centre), down compresses', () => {
    expect(axisScale(press, 100)).toEqual({ min: 3, max: 5 });
    // 140px up: k = 140 / 280 = 0.5.
    expect(axisScale(press, 240)).toEqual({ min: 3.5, max: 4.5 });
    // At the bottom: k = 140 / 40 = 3.5, and past it the pointer clamps to 0.
    expect(axisScale(press, 0)).toEqual({ min: 0.5, max: 7.5 });
    expect(axisScale(press, -500)).toEqual(axisScale(press, 0));
  });

  test('the factor never goes under 0.1, and a log scale scales in log space', () => {
    const r = axisScale(press, 1e6);
    expect(r.max - r.min).toBeCloseTo(0.2, 9);
    const log = axisScale({ lo: 1, hi: 100, log: true, from: 100, h: 201 }, 240);
    expect(log.min).toBeCloseTo(10 ** 0.5, 9);
    expect(log.max).toBeCloseTo(10 ** 1.5, 9);
  });

  test('a wheel step scales around the centre: up narrows, down widens, log in log space', () => {
    const up = axisWheel(3, 5, false, -100)!;
    expect((up.min + up.max) / 2).toBeCloseTo(4, 9);
    expect(up.max - up.min).toBeCloseTo(2 * Math.exp(-0.15), 9);
    const down = axisWheel(3, 5, false, 100)!;
    expect(down.max - down.min).toBeCloseTo(2 * Math.exp(0.15), 9);
    const log = axisWheel(1, 100, true, 100)!;
    expect(Math.sqrt(log.min * log.max)).toBeCloseTo(10, 9);
    expect(axisWheel(3, 5, false, 1e6)).toBeNull();
  });
});

describe('value-axis gestures, bound at ready (after the lazy uPlot load)', () => {
  type L = Map<string, (e: unknown) => void>;
  const node = (ls: L, rect: { left: number; top: number; right: number; bottom: number }) => ({
    style: {} as Record<string, string>,
    addEventListener: (t: string, fn: (e: unknown) => void) => ls.set(t, fn),
    removeEventListener: () => {},
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top }),
  });

  function setup() {
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: () => void) => frames.push(cb)) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
    const overL: L = new Map();
    const rootL: L = new Map();
    // The plot spans x 0-100, y 0-101; the value axis sits right of it. No `.u-axis` div exists (a 0-size gutter at init).
    const f = fake() as Fake & { over: ReturnType<typeof node>; root: ReturnType<typeof node>; axes: unknown[]; rect: unknown };
    f.over = node(overL, { left: 0, top: 0, right: 100, bottom: 101 });
    // uPlot's own cached over box (measured on enter, dropped on scroll/resize): the gestures read it, never the DOM.
    f.rect = f.over.getBoundingClientRect();
    f.root = node(rootL, { left: 0, top: 0, right: 140, bottom: 130 });
    f.axes = [{ scale: 'x', side: 2 }, { scale: 'y', side: 1 }];
    const it = interact({ panY: true, minSpan: 1 });
    const fn = it.range(() => ({ min: 3, max: 4 }));
    (it.plugin.hooks!.ready as unknown as (u: uPlot) => void)(asU(f));
    const ev = (x: number, y: number, pointerType = 'mouse') => ({ clientX: x, clientY: y, button: 0, pointerId: 1, pointerType, target: f.root });
    return { f, it, fn, rootL, overL, frames, ev };
  }

  test('a drag on the axis area pins the rescaled window; a plot press or a time-axis press does not', () => {
    const realRaf = globalThis.requestAnimationFrame;
    const realCaf = globalThis.cancelAnimationFrame;
    try {
      const { f, fn, rootL, frames, ev } = setup();
      const u = asU(f);
      rootL.get('pointerdown')!(ev(50, 50));
      rootL.get('pointermove')!(ev(50, 0));
      rootL.get('pointerdown')!(ev(120, 120));
      rootL.get('pointermove')!(ev(120, 0));
      expect(frames.length).toBe(0);
      expect(fn(u, 0, 1, 'y')).toEqual([3, 4]);
      // Press 51px above the bottom, drag 50px up: k = (51 + 20) / (101 + 20).
      rootL.get('pointerdown')!(ev(120, 50));
      rootL.get('pointermove')!(ev(120, 0));
      expect(frames.length).toBe(1);
      frames[0]!();
      // The pin re-runs the range fns through an x write over the same window.
      expect(f.writes).toEqual(['x:0-10']);
      const k = 71 / 121;
      const [min, max] = fn(u, 0, 1, 'y');
      expect(min).toBeCloseTo(3.5 - 0.5 * k, 9);
      expect(max).toBeCloseTo(3.5 + 0.5 * k, 9);
      rootL.get('pointerup')!(ev(120, 0));
      // A double-click on the axis returns to auto-scale.
      rootL.get('dblclick')!(ev(120, 50));
      expect(fn(u, 0, 1, 'y')).toEqual([3, 4]);
    } finally {
      globalThis.requestAnimationFrame = realRaf;
      globalThis.cancelAnimationFrame = realCaf;
    }
  });

  test('a touch drag on the axis rescales and its touchstart is cancelled; a touch on the plot scrolls the page', () => {
    const realRaf = globalThis.requestAnimationFrame;
    const realCaf = globalThis.cancelAnimationFrame;
    try {
      const { f, fn, rootL, frames, ev } = setup();
      let cancelled = 0;
      const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }], preventDefault: () => cancelled++ });
      rootL.get('touchstart')!(touch(50, 50));
      expect(cancelled).toBe(0);
      rootL.get('touchstart')!(touch(120, 50));
      expect(cancelled).toBe(1);
      rootL.get('pointerdown')!(ev(120, 50, 'touch'));
      rootL.get('pointermove')!(ev(120, 0, 'touch'));
      frames[0]!();
      const k = 71 / 121;
      const [min, max] = fn(asU(f), 0, 1, 'y');
      expect(min).toBeCloseTo(3.5 - 0.5 * k, 9);
      expect(max).toBeCloseTo(3.5 + 0.5 * k, 9);
    } finally {
      globalThis.requestAnimationFrame = realRaf;
      globalThis.cancelAnimationFrame = realCaf;
    }
  });

  test('a wheel over the axis scales the value window; over the plot it is left to the time zoom', () => {
    const realRaf = globalThis.requestAnimationFrame;
    const realCaf = globalThis.cancelAnimationFrame;
    try {
      const { f, fn, rootL, overL, frames } = setup();
      let cancelled = 0;
      const wheel = (x: number, deltaY: number) => ({ clientX: x, clientY: 50, deltaX: 0, deltaY, preventDefault: () => cancelled++ });
      rootL.get('wheel')!(wheel(50, -100));
      expect(cancelled).toBe(0);
      expect(frames.length).toBe(0);
      rootL.get('wheel')!(wheel(120, -100));
      rootL.get('wheel')!(wheel(120, -100));
      expect(cancelled).toBe(2);
      expect(frames.length).toBe(1);
      frames[0]!();
      // Two steps stack on the pinned window; x is written over the same window, never zoomed.
      expect(f.writes).toEqual(['x:0-10']);
      const [min, max] = fn(asU(f), 0, 1, 'y') as [number, number];
      expect((min + max) / 2).toBeCloseTo(3.5, 9);
      expect(max - min).toBeCloseTo(Math.exp(-0.3), 9);
      // The plot's own wheel still zooms time.
      overL.get('wheel')!(wheel(50, 100));
      frames[1]!();
      expect(f.scales.x!.max! - f.scales.x!.min!).toBeCloseTo(10 * Math.exp(0.15), 6);
    } finally {
      globalThis.requestAnimationFrame = realRaf;
      globalThis.cancelAnimationFrame = realCaf;
    }
  });

  test('hovering the value axis shows the resize cursor, the plot does not', () => {
    const realRaf = globalThis.requestAnimationFrame;
    const realCaf = globalThis.cancelAnimationFrame;
    try {
      const { f, rootL, ev } = setup();
      rootL.get('pointermove')!(ev(120, 50));
      expect(f.root.style.cursor).toBe('ns-resize');
      rootL.get('pointermove')!(ev(50, 50));
      expect(f.root.style.cursor).toBe('');
    } finally {
      globalThis.requestAnimationFrame = realRaf;
      globalThis.cancelAnimationFrame = realCaf;
    }
  });
});
