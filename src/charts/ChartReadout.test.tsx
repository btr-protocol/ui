import { expect, test } from 'bun:test';
import { mount, useDom } from '../../test/dom';
import { signal } from '@preact/signals';
import { render } from 'preact-render-to-string';
import { ChartReadout } from './ChartReadout';
import { type MetricSeriesSpec, hiddenBy } from './metricChartMath';
import { type Readout, readoutRows } from './readout';

useDom();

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

// SSR does not subscribe to signals: this only checks the box renders what the signal holds at render time. The
// paint -> readout signal -> box wiring is driven for real in MetricChart.readout.test.tsx.
test('the box renders what the readout signal holds at render time', () => {
  const r = signal<Readout | null>(readoutOf(S, [leg('a', 1)]));
  expect(render(<ChartReadout readout={r} />)).not.toContain('latest');
  r.value = readoutOf(null, [leg('a', 1)]);
  expect(render(<ChartReadout readout={r} />)).toContain('latest');
});

test('a long label truncates in a track that can shrink; the figure keeps its width', () => {
  const one = box(readoutOf(S, [leg('a'.repeat(60), 1)]));
  expect(one).toContain('auto-cols-[minmax(0,1fr)]');
  expect(one).toMatch(/class="min-w-0 truncate[^"]*"/);
  expect(one).toMatch(/class="ml-auto shrink-0[^"]*"/);
  const two = box(readoutOf(S, legs(6)));
  expect(two).toContain('auto-cols-[minmax(0,1fr)]');
  expect(two).toContain('grid-flow-col');
});

test('seven cells: two columns, four rows (6 legs + total)', () => {
  const html = box(readoutOf(S, legs(6)));
  expect(html).toContain('grid-flow-col');
  expect(html).toContain('repeat(4, auto)');
  expect(html).toContain('truncate');
});

test('six legs: no cue, no caption (one leg over the cap is shown whole)', () => {
  const html = box(readoutOf(S, legs(6)));
  expect(html).not.toContain('more');
  expect(html).not.toContain('Top 5');
  expect(html).toContain('s5');
});

test('past the cap: the best five by rank, a caption and +N more', () => {
  const html = box(readoutOf(S, legs(13)));
  expect(html).toContain('Top 5');
  expect(html).toContain('+8 more');
  expect(html).toContain('s12');
  expect(html).not.toContain('s0<');
  expect(html).toContain('repeat(4, auto)');
});

test('worst ranks the lowest readings and captions Worst 5', () => {
  const html = render(<ChartReadout readout={signal<Readout | null>(readoutOf(S, legs(8)))} rank="worst" />);
  expect(html).toContain('Worst 5');
  expect(html).toContain('+3 more');
  expect(html).toContain('s0<');
  expect(html).not.toContain('s7<');
});

test('the focused series shows even outside the cap, and a Total stays pinned', () => {
  const r = signal<Readout | null>(readoutOf(S, legs(10)));
  const focus = signal<ReadonlySet<string>>(new Set(['s0']));
  const html = render(<ChartReadout readout={r} rank="top" focus={focus} />);
  expect(html).toContain('s0<');
  expect(html).toContain('s9<');
  expect(html).toContain('+5 more');
  const withTotal = render(<ChartReadout readout={signal<Readout | null>(readoutOf(S, legs(10)))} rank="top" />);
  expect(withTotal).toContain('Total');
});

test('hidden rows are skipped', () => {
  const r = readoutRows({ series: [leg('shown', 1), leg('gone', 9)], hidden: (s) => s.id === 'gone', at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const html = box(r);
  expect(html).toContain('shown');
  expect(html).not.toContain('gone');
});

// The readout's time is ms (readout.ts); timeLabel takes seconds (lib/chart.ts). Real Dec 2026 buckets, not the 1970 fixtures above.
const DEC = (day: number, hour = 0) => Date.UTC(2026, 11, day, hour);
test('the box dates a bucket in its own UTC day and clock, at hover and at rest', () => {
  const week: MetricSeriesSpec[] = [{ id: 'vol', label: 'Volume', type: 'area', color: '#abcdef', points: [DEC(2), DEC(6), DEC(8, 18)].map((t, i) => ({ t, v: (i + 1) * 100 })) }];
  expect(box(readoutOf(DEC(6), week))).toContain('Dec 6, 00:00');
  expect(box(readoutOf(DEC(6), week))).not.toContain('latest');
  expect(box(readoutOf(null, week))).toContain('Dec 8, 18:00');
  expect(box(readoutOf(null, week))).toContain('latest');
});

test('a pinned row stays past the cap and the cap applies to the rest', () => {
  const pinned: MetricSeriesSpec = { ...leg('zone', 0), pinned: true };
  const html = render(<ChartReadout readout={signal<Readout | null>(readoutOf(S, [...legs(12), pinned]))} rank="top" />);
  expect(html).toContain('zone<');
  expect(html).toContain('s11<');
  expect(html).not.toContain('s0<');
  expect(html).toContain('+7 more');
});

test('the caption names the rank: Top, Worst, or Largest for deviation', () => {
  const r = signal<Readout | null>(readoutOf(S, legs(8)));
  expect(render(<ChartReadout readout={r} rank="top" />)).toContain('Top 5');
  expect(render(<ChartReadout readout={r} rank="worst" />)).toContain('Worst 5');
  const dev = render(<ChartReadout readout={r} rank="deviation" />);
  expect(dev).toContain('Largest 5');
  expect(dev).not.toContain('Worst 5');
});

test('the caption truncates in its track rather than overflowing a 390 px plot', () => {
  const html = box(readoutOf(S, legs(8)));
  expect(html).toMatch(/class="ml-auto min-w-0 truncate"/);
  expect(html).not.toMatch(/class="ml-auto[^"]*whitespace-nowrap/);
});

const splitBox = (r: Readout, rank: 'top' | 'worst' = 'worst') => render(<ChartReadout readout={signal<Readout | null>(r)} rank={rank} split />);

// The two columns of a split box, read from the DOM: the grid's children, left then right.
const columnsOf = (host: HTMLElement) => [...(host.querySelector<HTMLElement>('[class*="grid-cols-"]')?.children ?? [])].map((c) => c.textContent ?? '');
const boxOf = (host: HTMLElement) => host.querySelector<HTMLElement>('[aria-hidden="true"]')!;

test('split: the legs sit in the left column, the global rows (zone, Total) in the right', () => {
  const zone: MetricSeriesSpec = { id: 'pool', label: 'Pool', type: 'area', color: '#777777', points: [{ t: S, v: 9 }], pinned: true };
  const { host, unmount } = mount(<ChartReadout readout={signal<Readout | null>(readoutOf(S, [...legs(8), zone]))} rank="worst" split />);
  const [left, right] = columnsOf(host);
  expect(columnsOf(host)).toHaveLength(2);
  expect(left).toContain('s0');
  expect(left).toContain('s2');
  expect(left).toContain('+5 more');
  expect(left).not.toContain('Pool');
  expect(left).not.toContain('Total');
  expect(right).toContain('Pool');
  expect(right).toContain('Total');
  expect(right).not.toContain('s0');
  expect(host.textContent).toContain('Worst 3');
  unmount();
});

test('split: Selected absent when only a pinned zone is hidden', () => {
  const zone: MetricSeriesSpec = { id: 'pool', label: 'Pool', type: 'area', color: '#777777', points: [{ t: S, v: 9 }], pinned: true };
  const series = [leg('a', 1), leg('b', 2), zone];
  const r = readoutRows({ series, hidden: (s) => s.id === 'pool', at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const { host, unmount } = mount(<ChartReadout readout={signal<Readout | null>(r)} split />);
  expect(host.textContent).not.toContain('Selected');
  unmount();
});

test('split: Selected present in the right column when a leg is hidden', () => {
  const series = [leg('a', 1), leg('b', 2), leg('c', 3)];
  const r = readoutRows({ series, hidden: hiddenBy(new Set(['b'])), at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const { host, unmount } = mount(<ChartReadout readout={signal<Readout | null>(r)} split />);
  const [, right] = columnsOf(host);
  expect(right).toContain('Selected');
  expect(right).toContain('4.0');
  expect(right).toContain('Total');
  unmount();
});

test('split: a single visible leg with nothing hidden gives no Selected and a single column', () => {
  const { host, unmount } = mount(<ChartReadout readout={signal<Readout | null>(readoutOf(S, [leg('a', 1)]))} split />);
  expect(host.textContent).not.toContain('Selected');
  expect(columnsOf(host)).toHaveLength(1);
  expect(columnsOf(host)[0]).toContain('a');
  expect(boxOf(host).className).toContain('max-w-[min(20rem');
  unmount();
});

test('split: legs all hidden leaves the Total alone, one column at the single-column width', () => {
  const series = [leg('a', 1), leg('b', 2)];
  const r = readoutRows({ series, hidden: () => true, at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const { host, unmount } = mount(<ChartReadout readout={signal<Readout | null>(r)} split />);
  const cols = columnsOf(host);
  expect(cols).toHaveLength(1);
  expect(cols[0]).toContain('Total');
  expect(cols[0]).not.toContain('Selected');
  expect(host.querySelector('[class*="grid-cols-[minmax(0,1fr)_"]')).toBeNull();
  expect(boxOf(host).className).toContain('max-w-[min(20rem');
  unmount();
});

test('split: a Selected row sits on the right only while a series is hidden', () => {
  const series = [leg('a', 1), leg('b', 2), leg('c', 3)];
  const hiddenB = readoutRows({ series, hidden: hiddenBy(new Set(['b'])), at: S, fmtOf: () => (v: number) => v.toFixed(1) });
  const html = splitBox(hiddenB, 'top');
  expect(html).toContain('Selected<');
  expect(html).toContain('4.0');
  expect(html).not.toContain('b<');
  expect(splitBox(readoutOf(S, series), 'top')).not.toContain('Selected');
});

test('split: no globals means one column, no split template', () => {
  // Unstacked legs: no Total, so the box has no global rows.
  const html = splitBox(readoutOf(S, [{ ...leg('a', 1), stack: false }, { ...leg('b', 2), stack: false }]), 'top');
  expect(html).not.toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');
  expect(html).not.toContain('Worst 3');
  expect(html).toContain('grid-cols-[minmax(0,1fr)]');
});

test('split: the flat default keeps the Top 5 grid, Total included', () => {
  const html = box(readoutOf(S, legs(8)));
  expect(html).toContain('Top 5');
  expect(html).not.toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');
});
