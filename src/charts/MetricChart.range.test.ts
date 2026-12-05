/**
 * The `range` series: a band between each point's two edges. Pinned here: the edges are aligned columns
 * (normalised per point), a range never opens its axis at zero or feeds a stack, its band is picked between
 * its own edges (overlay-aware, never when `pick: false` or an edge is missing or hidden), and the uPlot
 * band and edge options MetricChart is wired to are exact (fill alpha, direction, hidden edge).
 */

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { exportCsv } from './MetricChart';
import { distinctShade } from './colors';
import {
  type MetricSeriesSpec,
  type PickPlot,
  RANGE_DIM_RATIO,
  RANGE_EDGE_ALPHA,
  RANGE_EDGE_WIDTH,
  RANGE_FILL_ALPHA,
  alpha,
  isStacked,
  nonNegative,
  paneTable,
  pickSeries,
  rangeBandOptions,
  rangeBands,
  rangeEdgeColor,
  rangeEdgeOptions,
  scaleRule,
} from './metricChartMath';

const BLUE = distinctShade(0, 'dark');
const PINK = distinctShade(2, 'dark');

const range = (over: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id: 'band',
  label: 'Band',
  type: 'range',
  color: BLUE,
  points: [
    { t: 0, v: 101, lo: 99 },
    { t: 1000, v: 102, lo: 100 },
  ],
  ...over,
});

const line = (): MetricSeriesSpec => ({
  id: 'mark',
  label: 'Mark',
  type: 'line',
  color: PINK,
  points: [
    { t: 0, v: 100 },
    { t: 1000, v: 101 },
  ],
});

const PANE = {};

// y in px: 1000 - value, so the band 99..101 spans 899..901 px.
const plot = (series: MetricSeriesSpec[], hidden: (spec: MetricSeriesSpec) => boolean = () => false) => {
  const { cols, data } = paneTable(series, PANE, hidden);
  const u: PickPlot = {
    data,
    series: [{}, ...cols.map((c) => ({ show: !hidden(c.spec) }))],
    scales: { y: { min: 0 } },
    valToPos: (v) => 1000 - v,
  };
  return { cols, u };
};

describe('range columns', () => {
  test('two aligned edge columns: upper from v, lower from lo', () => {
    const { cols, data } = paneTable([range()], PANE);
    expect(cols.map((c) => c.bound)).toEqual(['hi', 'lo']);
    expect(data[1]).toEqual([101, 102]);
    expect(data[2]).toEqual([99, 100]);
  });

  test('inverted points are normalised: the upper edge is the larger value, whatever the order', () => {
    const { cols, data } = paneTable([range({ points: [{ t: 0, v: 99, lo: 101 }] })], PANE);
    expect(cols.map((c) => c.bound)).toEqual(['hi', 'lo']);
    expect(data[1]).toEqual([101]);
    expect(data[2]).toEqual([99]);
    const { cols: c2, u } = plot([range({ points: [{ t: 0, v: 99, lo: 101 }] })]);
    expect(pickSeries(u, 0, c2, 900)?.id).toBe('band');
  });

  test('a null edge is a gap on its own column, never picked', () => {
    const { cols, data, u } = (() => {
      const r = range({
        points: [
          { t: 0, v: null, lo: 99 },
          { t: 1000, v: 101, lo: null },
        ],
      });
      const x = plot([r]);
      return { ...x, data: x.u.data };
    })();
    expect(cols.length).toBe(2);
    expect(data[1]).toEqual([null, 101]);
    expect(data[2]).toEqual([99, null]);
    expect(pickSeries(u, 0, cols, 900)).toBeNull();
    expect(pickSeries(u, 1, cols, 900)).toBeNull();
  });

  test('a range is never zero-based: a non-negative band does not open the axis at 0', () => {
    expect(scaleRule([range()], PANE, 'y').floorAtZero).toBe(false);
    expect(scaleRule([{ ...range(), zeroBase: true }], PANE, 'y').floorAtZero).toBe(true);
  });

  test('a negative lower edge makes the scale not non-negative', () => {
    expect(nonNegative(range().points)).toBe(true);
    expect(nonNegative([{ t: 0, v: 1, lo: -1 }])).toBe(false);
  });

  test('a range never feeds a stack, as a contributor or a receiver', () => {
    const area = (): MetricSeriesSpec => ({
      id: 'area',
      label: 'Area',
      type: 'area',
      color: PINK,
      stack: true,
      points: [
        { t: 0, v: 5 },
        { t: 1000, v: 6 },
      ],
    });
    expect(isStacked(range({ stack: true }))).toBe(false);
    const alone = paneTable([area()], PANE).data[1];
    const beside = paneTable([range({ stack: true }), area()], PANE).data;
    const areaCol = paneTable([range({ stack: true }), area()], PANE).cols.findIndex((c) => c.spec.id === 'area') + 1;
    expect(beside[areaCol]).toEqual(alone);
  });

  test('a stacked series under a range is not lifted by it', () => {
    const below: MetricSeriesSpec = { id: 'a', label: 'a', type: 'area', color: PINK, stack: true, points: [{ t: 0, v: 5 }] };
    const above: MetricSeriesSpec = { id: 'b', label: 'b', type: 'area', color: PINK, stack: true, points: [{ t: 0, v: 1 }] };
    const withRange = paneTable([below, range({ stack: true, points: [{ t: 0, v: 50, lo: 40 }] }), above], PANE);
    const without = paneTable([below, above], PANE);
    const col = (r: ReturnType<typeof paneTable>, id: string) => r.data[r.cols.findIndex((c) => c.spec.id === id) + 1];
    // The running total of 'b' is 5 + 1 = 6 with or without the range beside it.
    expect(col(withRange, 'b')).toEqual([6]);
    expect(col(withRange, 'b')).toEqual(col(without, 'b'));
  });

  test('rangeBands points at the uPlot series of each band edge (column + 1)', () => {
    const { cols } = paneTable([line(), range()], PANE);
    expect(rangeBands(cols).map((b) => [b.hi, b.lo, b.spec.id])).toEqual([[2, 3, 'band']]);
  });
});

describe('range pick', () => {
  test('the pointer inside the band picks it', () => {
    const { cols, u } = plot([range()]);
    expect(pickSeries(u, 0, cols, 900)?.id).toBe('band');
  });

  test('the pointer outside the band does not', () => {
    const { cols, u } = plot([range()]);
    expect(pickSeries(u, 0, cols, 950)).toBeNull();
  });

  test('pick: false is never picked', () => {
    const { cols, u } = plot([range({ pick: false })]);
    expect(pickSeries(u, 0, cols, 900)).toBeNull();
  });

  test('a hidden edge removes the band from the pick', () => {
    const { cols, u } = plot([range()]);
    u.series = [{}, { show: true }, { show: false }];
    expect(pickSeries(u, 0, cols, 900)).toBeNull();
  });

  test('an overlay range is picked before a stacked area under it; a plain range is not', () => {
    const area: MetricSeriesSpec = { id: 'area', label: 'Area', type: 'area', color: PINK, stack: true, points: [{ t: 0, v: 100 }] };
    const over = plot([area, range({ overlay: true, points: [{ t: 0, v: 90, lo: 70 }] })]);
    expect(pickSeries(over.u, 0, over.cols, 920)?.id).toBe('band');
    const plain = plot([area, range({ points: [{ t: 0, v: 90, lo: 70 }] })]);
    expect(pickSeries(plain.u, 0, plain.cols, 920)?.id).toBe('area');
  });
});

describe('band wiring (what MetricChart hands uPlot)', () => {
  test('one band per range series: series [hi, lo], dir -1, the spec colour at its opacity', () => {
    const { cols } = paneTable([line(), range({ opacity: 0.3 })], PANE);
    const [b] = rangeBandOptions(cols, () => false, () => false);
    expect(b?.series).toEqual([2, 3]);
    expect(b?.dir).toBe(-1);
    expect(b?.fill()).toBe(alpha(BLUE, 0.3));
  });

  test('the default fill is RANGE_FILL_ALPHA; a faded band takes RANGE_DIM_RATIO of it', () => {
    const { cols } = paneTable([range()], PANE);
    expect(rangeBandOptions(cols, () => false, () => false)[0]?.fill()).toBe(alpha(BLUE, RANGE_FILL_ALPHA));
    expect(rangeBandOptions(cols, () => false, (id) => id === 'band')[0]?.fill()).toBe(
      alpha(BLUE, RANGE_FILL_ALPHA * RANGE_DIM_RATIO),
    );
  });

  test('a band with either edge hidden is left out; the other band stays', () => {
    // Columns: band A hi 0, lo 1; band B hi 2, lo 3. uPlot series are column + 1.
    const { cols } = paneTable([range(), range({ id: 'other', color: PINK, points: [{ t: 0, v: 5, lo: 4 }] })], PANE);
    const series = (hidden: (k: number) => boolean) => rangeBandOptions(cols, hidden, () => false).map((b) => b.series);
    expect(series(() => false)).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(series((k) => k === 1)).toEqual([[3, 4]]);
    expect(series((k) => k === 2)).toEqual([[1, 2]]);
  });

  test('the edge stroke is the spec colour at rest, ignores opacity, and the faded alpha when dimmed', () => {
    const s = range({ opacity: 0.2 });
    expect(rangeEdgeOptions(s, false).stroke()).toBe(BLUE);
    expect(rangeEdgeOptions(s, true).stroke()).toBe(alpha(BLUE, RANGE_EDGE_ALPHA));
    expect(rangeEdgeOptions(s, false).width).toBe(RANGE_EDGE_WIDTH);
    expect(rangeEdgeColor(s, false)).toBe(BLUE);
  });

  test('MetricChart is wired to these helpers (removing the wiring fails here)', () => {
    const src = readFileSync(new URL('./MetricChart.tsx', import.meta.url), 'utf8');
    expect(src).toContain('rangeBandOptions(cols, (k) => p.hidden(cols[k]!.spec), dimmed)');
    expect(src).toContain('...rangeEdgeOptions(s, dimmed(s.id))');
    expect(src).toContain("c.spec.type === 'range' ? rangeEdgeColor(c.spec, false) : strokeOf(c.spec)");
  });
});

describe('export', () => {
  test('the CSV carries the upper edge only, as the changelog says', () => {
    const csv = exportCsv([range({ points: [{ t: 0, v: 101, lo: 99 }] })]);
    expect(csv).toBe('time_utc,Band\n1970-01-01T00:00:00.000Z,101');
  });
});
