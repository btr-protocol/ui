import { expect, test } from 'bun:test';
import { type MetricSeriesSpec, alignSeries, paneTable } from './metricChartMath';

const h = (id: string, pts: [number, number | null][], extra: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id,
  label: id,
  type: 'histogram',
  color: '#000000',
  points: pts.map(([t, v]) => ({ t, v })),
  ...extra,
});

test('alignSeries puts every table on the union of seconds, null where a table has no bucket', () => {
  expect(
    alignSeries([
      { xs: [1, 3], ys: [10, 30] },
      { xs: [2, 3], ys: [20, null] },
    ]),
  ).toEqual([
    [1, 2, 3],
    [10, null, 30],
    [null, 20, null],
  ]);
});

test('a negColor bar series splits into a positive and a negative column', () => {
  const { cols, data } = paneTable([h('net', [[0, 5], [60_000, -3]], { negColor: '#f00' })], {});
  expect(cols.map((c) => c.neg)).toEqual([false, true]);
  expect(data[1]).toEqual([5, null]);
  expect(data[2]).toEqual([null, -3]);
});

test('a log pane turns a zero into a gap', () => {
  const { data } = paneTable([h('a', [[0, 0], [60_000, 4]], { type: 'line' })], { log: true });
  expect(data[1]).toEqual([null, 4]);
});
