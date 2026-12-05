/**
 * The `range` series: a band between each point's `lo` and `v`. Pinned here: its two edges are aligned
 * columns (upper from `v`, lower from `lo`), it never opens its axis at zero, its band is picked between
 * its own edges (and never when `pick: false` or hidden), and a negative lower edge is not non-negative.
 */

import { describe, expect, test } from 'bun:test';
import {
  type MetricSeriesSpec,
  type PickPlot,
  nonNegative,
  paneTable,
  pickSeries,
  rangeBands,
  scaleRule,
} from './metricChartMath';

const range = (over: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id: 'band',
  label: 'Band',
  type: 'range',
  color: '#3d7eff',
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
  color: '#e94cef',
  points: [
    { t: 0, v: 100 },
    { t: 1000, v: 101 },
  ],
});

const PANE = {};

describe('range columns', () => {
  test('two aligned edge columns: upper from v, lower from lo', () => {
    const { cols, data } = paneTable([range()], PANE);
    expect(cols.map((c) => c.bound)).toEqual(['hi', 'lo']);
    expect(data[1]).toEqual([101, 102]);
    expect(data[2]).toEqual([99, 100]);
  });

  test('a range is never zero-based: a non-negative band does not open the axis at 0', () => {
    expect(scaleRule([range()], PANE, 'y').floorAtZero).toBe(false);
    expect(scaleRule([{ ...range(), zeroBase: true }], PANE, 'y').floorAtZero).toBe(true);
  });

  test('a negative lower edge makes the scale not non-negative', () => {
    expect(nonNegative(range().points)).toBe(true);
    expect(nonNegative([{ t: 0, v: 1, lo: -1 }])).toBe(false);
  });

  test('rangeBands points at the uPlot series of each band edge (column + 1)', () => {
    const { cols } = paneTable([line(), range()], PANE);
    expect(rangeBands(cols).map((b) => [b.hi, b.lo, b.spec.id])).toEqual([[2, 3, 'band']]);
  });
});

describe('range pick', () => {
  // y in px: 1000 - value, so the band 99..101 spans 899..901 px.
  const plot = (series: MetricSeriesSpec[]) => {
    const { cols, data } = paneTable(series, PANE);
    const u: PickPlot = {
      data,
      series: [{}, ...cols.map(() => ({ show: true }))],
      scales: { y: { min: 0 } },
      valToPos: (v) => 1000 - v,
    };
    return { cols, u };
  };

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
});
