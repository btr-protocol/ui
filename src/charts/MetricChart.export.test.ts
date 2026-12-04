import { expect, test } from 'bun:test';
import { exportCsv } from './MetricChart';
import type { MetricSeriesSpec } from './metricChartMath';

const s = (id: string, label: string, points: [number, number | null][]): MetricSeriesSpec => ({
  id,
  label,
  type: 'line',
  color: '#000000',
  points: points.map(([t, v]) => ({ t, v })),
});

test('CSV: one row per bucket, null cells blank, labels quoted when they need it', () => {
  const csv = exportCsv([
    s('a', 'TVL, USD', [[0, 1], [60_000, 2]]),
    s('b', 'Fees', [[60_000, 5]]),
  ]);
  expect(csv.split('\n')).toEqual([
    'time_utc,"TVL, USD",Fees',
    '1970-01-01T00:00:00.000Z,1,',
    '1970-01-01T00:01:00.000Z,2,5',
  ]);
});

test('a label shared by two series gets its id appended, never overwritten', () => {
  const csv = exportCsv([s('p1', 'USDC', [[0, 1]]), s('p2', 'USDC', [[0, 2]])]);
  expect(csv.split('\n')[0]).toBe('time_utc,USDC (p1),USDC (p2)');
});
