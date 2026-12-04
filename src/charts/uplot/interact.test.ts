import { describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { type MetricPaneSpec, type MetricSeriesSpec, fitRange, scaleRule } from '../metricChartMath';
import { createRangeGate, interact, keepX, writeX, writeXIfChanged } from './interact';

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
    expect(min).toBeCloseTo(-max, 9);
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
      const f = fake() as Fake & { over: unknown; root: unknown };
      f.over = el;
      f.root = el;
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
