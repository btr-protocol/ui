import { expect, test } from 'bun:test';
import { signal } from '@preact/signals';
import { render } from 'preact-render-to-string';
import { ChartReadout } from './ChartReadout';
import type { MetricSeriesSpec } from './metricChartMath';

const S = 60_000;
const leg = (id: string, v: number | null): MetricSeriesSpec => ({ id, label: id, type: 'area', color: '#abcdef', stack: true, points: [{ t: S, v }] });
const props = (at: number | null, series: MetricSeriesSpec[]) => ({
  at: signal<number | null>(at),
  series,
  hidden: () => false,
  fmtOf: () => (v: number) => v.toFixed(1),
});

test('rows and total', () => {
  const html = render(<ChartReadout {...props(S, [leg('protocol', 2), leg('lp', 3)])} />);
  expect(html).toContain('protocol');
  expect(html).toContain('5.0');
  expect(html).toContain('Total');
  expect(html).toContain('pointer-events-none');
});

test('at rest says latest', () => {
  expect(render(<ChartReadout {...props(null, [leg('a', 1)])} />)).toContain('latest');
  expect(render(<ChartReadout {...props(S, [leg('a', 1)])} />)).not.toContain('latest');
});

test('no reading: empty', () => {
  expect(render(<ChartReadout {...props(null, [])} />)).toBe('');
});
