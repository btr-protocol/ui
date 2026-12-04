import { expect, test } from 'bun:test';
import { type MetricSeriesSpec, barColorOf, strokeOf } from './metricChartMath';

const spec: MetricSeriesSpec = { id: 'a', label: 'A', type: 'line', color: '#ff0000', points: [] };

test('a stacked bar is opaque; an unstacked bar keeps its wash behind the lines', () => {
  expect(barColorOf({ ...spec, type: 'histogram', stack: true })).toBe('rgba(255, 0, 0, 1)');
  expect(barColorOf({ ...spec, type: 'histogram' })).toBe('rgba(255, 0, 0, 0.45)');
});

test('a series opacity sets its stroke alpha', () => {
  expect(strokeOf(spec)).toBe('rgba(255, 0, 0, 1)');
  expect(strokeOf({ ...spec, opacity: 0.4 })).toBe('rgba(255, 0, 0, 0.4)');
});
