import { expect, test } from 'bun:test';
import { signal } from '@preact/signals';
import { render } from 'preact-render-to-string';
import { ChartReadout } from './ChartReadout';
import type { MetricSeriesSpec } from './metricChartMath';
import { type Readout, readoutRows } from './readout';

const S = 60_000;
const leg = (id: string, v: number | null): MetricSeriesSpec => ({ id, label: id, type: 'area', color: '#abcdef', stack: true, points: [{ t: S, v }] });
const readoutOf = (at: number | null, series: MetricSeriesSpec[]) =>
  readoutRows({ series, hidden: () => false, at, fmtOf: () => (v: number) => v.toFixed(1) });
const box = (r: Readout) => render(<ChartReadout readout={signal<Readout | null>(r)} />);
const legs = (n: number) => Array.from({ length: n }, (_, i) => leg(`s${i}`, i + 1));

test('rows, total, and the box never takes the pointer', () => {
  const html = box(readoutOf(S, [leg('protocol', 2), leg('lp', 3)]));
  expect(html).toContain('protocol');
  expect(html).toContain('5.0');
  expect(html).toContain('Total');
  expect(html).toContain('pointer-events-none');
});

test('at rest says latest', () => {
  expect(box(readoutOf(null, [leg('a', 1)]))).toContain('latest');
  expect(box(readoutOf(S, [leg('a', 1)]))).not.toContain('latest');
});

test('no reading: empty', () => {
  expect(box(readoutOf(null, []))).toBe('');
});

test('the readout signal drives the box: a write re-renders it', () => {
  const r = signal<Readout | null>(readoutOf(S, [leg('a', 1)]));
  expect(render(<ChartReadout readout={r} />)).not.toContain('latest');
  r.value = readoutOf(null, [leg('a', 1)]);
  expect(render(<ChartReadout readout={r} />)).toContain('latest');
});

test('seven cells: two columns, four rows (6 legs + total)', () => {
  const html = box(readoutOf(S, legs(6)));
  expect(html).toContain('grid-flow-col');
  expect(html).toContain('repeat(4, auto)');
  expect(html).toContain('truncate');
});

test('13 legs and their total fit: two columns of seven, no cue', () => {
  const html = box(readoutOf(S, legs(13)));
  expect(html).toContain('repeat(7, auto)');
  expect(html).not.toContain('more');
});

test('past 14 cells the last one reads +N more', () => {
  const html = box(readoutOf(S, legs(20)));
  expect(html).toContain('+8 more');
  expect(html).toContain('repeat(7, auto)');
});

test('hidden rows are skipped', () => {
  const r = readoutRows({ series: [leg('shown', 1), leg('gone', 9)], hidden: (s) => s.id === 'gone', at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const html = box(r);
  expect(html).toContain('shown');
  expect(html).not.toContain('gone');
});
