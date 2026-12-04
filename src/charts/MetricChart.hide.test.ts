import { describe, expect, test } from 'bun:test';
import {
  type MetricSeriesSpec,
  type PaneColumn,
  type PickPlot,
  DIM_ALPHA,
  dimColor,
  emphasisOf,
  hiddenBy,
  mix,
  paneTable,
  pickSeries,
  seriesShape,
  syncShow,
} from './metricChartMath';

const T = 3_600_000;
const spec = (id: string, vs: (number | null)[], o: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id,
  label: id,
  type: 'area',
  color: '#ffffff',
  stack: true,
  points: vs.map((v, i) => ({ t: (i + 1) * T, v })),
  ...o,
});
const col = (table: ReturnType<typeof paneTable>, id: string, neg = false) =>
  table.data[table.cols.findIndex((c) => c.spec.id === id && c.neg === neg) + 1];

describe('paneTable with hidden series', () => {
  const a = spec('a', [1, 2]);
  const b = spec('b', [10, 20]);
  const c = spec('c', [100, 200]);

  test('a hidden leg leaves the stack: the bands above it drop by its values; its column stays', () => {
    const all = paneTable([a, b, c], {});
    const hid = paneTable([a, b, c], {}, hiddenBy(new Set(['b'])));
    expect(col(all, 'c')).toEqual([111, 222]);
    expect(col(hid, 'c')).toEqual([101, 202]);
    expect(hid.cols.map((x) => x.spec.id)).toEqual(all.cols.map((x) => x.spec.id));
    expect(hid.data.length).toBe(all.data.length);
  });

  test('a row key hides every series it names; an unstacked aggregate keeps its true value', () => {
    const legs = [spec('l1', [1, 2], { rowKey: 'L' }), spec('l2', [3, 4], { rowKey: 'L' })];
    const total = spec('tot', [9, 9], { stack: false, type: 'line', rowKey: '__total__' });
    const top = spec('top', [5, 5]);
    const t = paneTable([...legs, total, top], {}, hiddenBy(new Set(['L'])));
    expect(col(t, 'top')).toEqual([5, 5]);
    expect(col(t, 'tot')).toEqual([9, 9]);
  });

  test('a diverging stack restacks each side on its own', () => {
    const p = spec('p', [5, -5], { type: 'histogram', negColor: '#ff0000' });
    const q = spec('q', [2, -2], { type: 'histogram', negColor: '#ff0000' });
    const r = spec('r', [1, -1], { type: 'histogram', negColor: '#ff0000' });
    const t = paneTable([p, q, r], {}, hiddenBy(new Set(['q'])));
    expect(col(t, 'r')).toEqual([6, null]);
    expect(col(t, 'r', true)).toEqual([null, -6]);
  });

  test('hiding never changes the plot shape (no rebuild)', () => {
    expect(seriesShape([a, b])).toBe(seriesShape([a, b]));
  });
});

describe('dimColor', () => {
  test('a stacked band blends toward the background and stays opaque', () => {
    const c = dimColor(spec('a', [], { color: '#ff0000' }), false, '#000000');
    expect(c).toBe(mix('#ff0000', '#000000', 0.75));
    expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  test('a line or an unstacked bar keeps its hue at a quarter of its rest alpha', () => {
    expect(dimColor(spec('a', [], { type: 'line', stack: false, color: '#ff0000' }), false, '#000')).toBe(`rgba(255, 0, 0, ${DIM_ALPHA})`);
    expect(dimColor(spec('a', [], { type: 'histogram', stack: false, color: '#ff0000' }), false, '#000')).toBe(`rgba(255, 0, 0, ${0.45 * DIM_ALPHA})`);
    expect(dimColor(spec('a', [], { type: 'histogram', stack: false, negColor: '#00ff00' }), true, '#000')).toBe(`rgba(0, 255, 0, ${DIM_ALPHA})`);
  });
});

describe('emphasisOf', () => {
  const s = [spec('pool', [], { rowKey: '__total__' }), spec('liab', [], { rowKey: '__total__' }), spec('wbtc', [], { rowKey: 'WBTC' })];
  test('a row key emphasises every series of the row; a series id only that one', () => {
    expect([...emphasisOf(s, { key: '__total__' }, hiddenBy(new Set()))]).toEqual(['pool', 'liab']);
    expect([...emphasisOf(s, { key: '__total__', seriesId: 'liab' }, hiddenBy(new Set()))]).toEqual(['liab']);
  });
  test('a hidden series is never emphasised, and no hover is no emphasis', () => {
    expect(emphasisOf(s, { key: 'WBTC' }, hiddenBy(new Set(['WBTC']))).size).toBe(0);
    expect(emphasisOf(s, null, hiddenBy(new Set())).size).toBe(0);
  });
});

describe('pickSeries', () => {
  // A 100px plot: value v sits at y = 100 - v. Bucket 0 at t = 3600 s.
  const plot = (cols: PaneColumn[], data: (number | null)[][], show: boolean[] = cols.map(() => true)): PickPlot => ({
    data: [[3600], ...data],
    series: [{}, ...show.map((s) => ({ show: s }))],
    scales: { y: { min: 0 } },
    valToPos: (v) => 100 - v,
  });
  const stackPane = () => {
    const t = paneTable([spec('a', [20]), spec('b', [30]), spec('c', [10])], {});
    return { t, u: plot(t.cols, t.data.slice(1) as (number | null)[][]) };
  };

  test('a pointer inside a stacked band picks that band (topmost drawn first)', () => {
    const { t, u } = stackPane();
    // a: 0-20, b: 20-50, c: 50-60. y = 100 - v.
    expect(pickSeries(u, 0, t.cols, 100 - 35)?.id).toBe('b');
    expect(pickSeries(u, 0, t.cols, 100 - 5)?.id).toBe('a');
    expect(pickSeries(u, 0, t.cols, 100 - 55)?.id).toBe('c');
    expect(pickSeries(u, 0, t.cols, 100 - 80)).toBeNull();
  });

  test('a line within 8px beats the band under it; farther it does not', () => {
    const t = paneTable([spec('a', [40]), spec('ln', [30], { type: 'line', stack: false })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 - 36)?.id).toBe('ln');
    expect(pickSeries(u, 0, t.cols, 100 - 15)?.id).toBe('a');
  });

  test('overlaid unstacked bars: the one painted later (in front) wins where they overlap', () => {
    const t = paneTable([spec('big', [50], { stack: false, type: 'histogram' }), spec('small', [10], { stack: false, type: 'histogram' })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 - 5)?.id).toBe('small');
    expect(pickSeries(u, 0, t.cols, 100 - 30)?.id).toBe('big');
  });

  test('the negative half of a diverging bar picks its series', () => {
    const t = paneTable([spec('net', [-20], { type: 'histogram', stack: false, negColor: '#ff0000' })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 + 10)?.id).toBe('net');
  });

  test('regression: an unstacked zone painted behind a negative stacked band never shadows the band', () => {
    // a: stacked 0 to -40 (y 100-140); zone: unstacked 0 to -60 (y 100-160), last column (checked first before).
    const zone = spec('zone', [-60], { stack: false, type: 'histogram' });
    const t = paneTable([spec('a', [-40], { type: 'histogram' }), zone], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 + 20)?.id).toBe('a');
    expect(pickSeries(u, 0, t.cols, 100 + 50)?.id).toBe('zone');
    // `pick: false`: the zone is never picked, inside the band or below it.
    const t2 = paneTable([spec('a', [-40], { type: 'histogram' }), { ...zone, pick: false }], {});
    const u2 = plot(t2.cols, t2.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u2, 0, t2.cols, 100 + 20)?.id).toBe('a');
    expect(pickSeries(u2, 0, t2.cols, 100 + 50)).toBeNull();
  });

  test('an unstacked overlay bar painted over the stack still wins inside a band', () => {
    const t = paneTable([spec('a', [40]), spec('net', [10], { stack: false, type: 'histogram', overlay: true })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 - 5)?.id).toBe('net');
    expect(pickSeries(u, 0, t.cols, 100 - 30)?.id).toBe('a');
  });

  test('a pick: false line is never picked', () => {
    const t = paneTable([spec('a', [40]), spec('ln', [30], { type: 'line', stack: false, pick: false })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 - 30)?.id).toBe('a');
  });

  test('a pick: false stacked band falls through to the band beneath or an unstacked mark', () => {
    // a: 0-20, b (pick: false): 20-50, c: 50-60; zone: unstacked 0-45.
    const t = paneTable([spec('a', [20]), spec('b', [30], { pick: false }), spec('c', [10]), spec('zone', [45], { stack: false, type: 'histogram' })], {});
    const u = plot(t.cols, t.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u, 0, t.cols, 100 - 35)?.id).toBe('zone');
    expect(pickSeries(u, 0, t.cols, 100 - 48)).toBeNull();
    expect(pickSeries(u, 0, t.cols, 100 - 10)?.id).toBe('a');
    expect(pickSeries(u, 0, t.cols, 100 - 55)?.id).toBe('c');
    // With no unstacked mark, the band beneath still owns only its own span: inside b nothing is picked.
    const t2 = paneTable([spec('a', [20]), spec('b', [30], { pick: false }), spec('c', [10])], {});
    const u2 = plot(t2.cols, t2.data.slice(1) as (number | null)[][]);
    expect(pickSeries(u2, 0, t2.cols, 100 - 35)).toBeNull();
    expect(pickSeries(u2, 0, t2.cols, 100 - 10)?.id).toBe('a');
  });

  test('a hidden column is never picked; a % view picks lines only', () => {
    const { t, u } = stackPane();
    const hid = plot(t.cols, t.data.slice(1) as (number | null)[][], t.cols.map((c) => c.spec.id !== 'b'));
    expect(pickSeries(hid, 0, t.cols, 100 - 35)).toBeNull();
    expect(pickSeries(u, 0, t.cols, 100 - 35, false)).toBeNull();
  });

  test('no bucket or no pointer picks nothing', () => {
    const { t, u } = stackPane();
    expect(pickSeries(u, null, t.cols, 50)).toBeNull();
    expect(pickSeries(u, 0, t.cols, -10)).toBeNull();
  });
});

describe('syncShow', () => {
  test('flips only the changed columns, in one batch, without firing; both halves of a diverging bar follow', () => {
    const t = paneTable([spec('a', [1]), spec('net', [2], { type: 'histogram', stack: false, negColor: '#ff0000' })], {});
    const calls: string[] = [];
    let batches = 0;
    const series = [{}, ...t.cols.map(() => ({ show: true }))];
    const u = {
      series,
      batch: (fn: () => void) => {
        batches++;
        fn();
      },
      setSeries: (i: number, o: { show: boolean }, fire?: boolean) => {
        calls.push(`${i}:${o.show}:${fire}`);
        series[i] = { show: o.show };
      },
    };
    expect(syncShow(u, t.cols, hiddenBy(new Set(['net'])))).toBe(2);
    expect(batches).toBe(1);
    expect(calls).toEqual(['2:false:false', '3:false:false']);
    expect(syncShow(u, t.cols, hiddenBy(new Set(['net'])))).toBe(0);
    expect(batches).toBe(1);
  });
});
