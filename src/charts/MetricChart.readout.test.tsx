import { expect, test } from 'bun:test';
import { act, mount, useUPlotDom } from '../../test/dom';
import { MetricChart, type MetricSeriesSpec } from './MetricChart';
import { uplotLib } from './uplot/lib';

useUPlotDom();

// Three stacked legs: at the latest bucket A=3, B=6, C=9, so the Total is 18; hiding B leaves A + C = 12.
const T = 3_600_000;
const legs: MetricSeriesSpec[] = ['a', 'b', 'c'].map((id, k) => ({
  id,
  label: id.toUpperCase(),
  type: 'area',
  stack: true,
  color: ['#ff0000', '#00ff00', '#0000ff'][k]!,
  points: [1, 2, 3].map((i) => ({ t: i * T, v: i * (k + 1) })),
}));
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));
/** The floating readout box: the one aria-hidden overlay the chart draws over its plot. */
const box = (host: HTMLElement) => host.querySelector<HTMLElement>('[aria-hidden="true"].pointer-events-none')!;
/** Each drawn row's label to its printed figure (the box's label cells are the truncating spans). */
const rowsOf = (host: HTMLElement) =>
  Object.fromEntries([...box(host).querySelectorAll('span.truncate')].map((l) => [l.textContent, l.nextElementSibling?.textContent]));

test('hiding a leg at rest repaints the box rows and the Total', async () => {
  const { host, unmount } = mount(<MetricChart id="readout-hide" title="Readout hide" series={legs} height={200} />);
  await settle();
  const before = rowsOf(host);
  expect(Object.keys(before)).toEqual(['A', 'B', 'C', 'Total']);
  act(() => host.querySelector<HTMLButtonElement>('button[data-series="b"]')!.click());
  await settle();
  const after = rowsOf(host);
  // The Total still sums all three legs; hiding B adds the Selected row, the visible sum (A + C).
  expect(Object.keys(after)).toEqual(['A', 'C', 'Total', 'Selected']);
  expect(after.Total).toBe(before.Total);
  expect(after.Selected).toBe('$12');
  unmount();
});

test('a hover paints the box for the hovered bucket; leaving returns it to the latest', async () => {
  const sync = 'readout-hover';
  const { host, unmount } = mount(<MetricChart id="readout-hover" title="Readout hover" syncId={sync} series={legs} height={200} />);
  await settle();
  expect(rowsOf(host)).toEqual({ A: '$3', B: '$6', C: '$9', Total: '$18' });
  const u = uplotLib()!.sync(sync).plots[0]!;
  u.over.dispatchEvent(new PointerEvent('pointerenter'));
  u.setCursor({ left: 10, top: 10 });
  await settle();
  expect(box(host).textContent).not.toContain('latest');
  expect(rowsOf(host)).toEqual({ A: '$1', B: '$2', C: '$3', Total: '$6' });
  u.over.dispatchEvent(new PointerEvent('pointerleave'));
  u.setCursor({ left: -10, top: -10 });
  await settle();
  expect(box(host).textContent).toContain('latest');
  expect(rowsOf(host)).toEqual({ A: '$3', B: '$6', C: '$9', Total: '$18' });
  unmount();
});

// Real UTC buckets of one week (ms, as the data carries them): the box must date the hovered bucket, not a 1970 or
// far-future one, and at rest name the latest bucket of the window.
const DEC = (day: number, hour = 0) => Date.UTC(2026, 11, day, hour);
const week: MetricSeriesSpec[] = [{ id: 'vol', label: 'Volume', type: 'area', color: '#3366ff', points: [DEC(2), DEC(6), DEC(8, 18)].map((t, i) => ({ t, v: (i + 1) * 100 })) }];
test('the box dates the hovered bucket and, at rest, the latest bucket of the window', async () => {
  const sync = 'readout-date';
  const { host, unmount } = mount(<MetricChart id="readout-date" title="Readout date" syncId={sync} series={week} height={200} />);
  await settle();
  expect(box(host).textContent).toContain('Dec 8, 18:00');
  expect(box(host).textContent).toContain('latest');
  const u = uplotLib()!.sync(sync).plots[0]!;
  u.over.dispatchEvent(new PointerEvent('pointerenter'));
  u.setCursor({ left: u.valToPos(DEC(6) / 1000, 'x'), top: 10 });
  await settle();
  expect(box(host).textContent).toContain('Dec 6, 00:00');
  expect(box(host).textContent).not.toContain('latest');
  expect(rowsOf(host)).toEqual({ Volume: '$200' });
  unmount();
});

// Seven unstacked legs at one bucket (values 1..7): past the cap the box keeps the five best by rank and says so.
const many: MetricSeriesSpec[] = Array.from({ length: 7 }, (_, k) => ({ id: `l${k}`, label: `L${k}`, type: 'line', color: '#123456', points: [{ t: T, v: k + 1 }] }));
test('past the cap: the top three legs, a caption, and a legend-focused series shown past it', async () => {
  const { host, unmount } = mount(<MetricChart id="readout-cap" title="Readout cap" series={many} height={200} />);
  await settle();
  expect(box(host).textContent).toContain('Top 3');
  expect(box(host).textContent).toContain('+4 more');
  expect(Object.keys(rowsOf(host))).not.toContain('L0');
  act(() => {
    host.querySelector<HTMLButtonElement>('button[data-series="l0"]')!.dispatchEvent(new PointerEvent('pointerenter'));
  });
  await settle();
  expect(Object.keys(rowsOf(host))).toContain('L0');
  expect(box(host).textContent).toContain('+4 more');
  unmount();
});

test('readoutRank worst: the lowest three, captioned Worst 3', async () => {
  const { host, unmount } = mount(<MetricChart id="readout-worst" title="Readout worst" readoutRank="worst" series={many} height={200} />);
  await settle();
  expect(box(host).textContent).toContain('Worst 3');
  expect(Object.keys(rowsOf(host))).toContain('L0');
  expect(Object.keys(rowsOf(host))).not.toContain('L6');
  unmount();
});
