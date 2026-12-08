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
  expect(Object.keys(after)).toEqual(['A', 'C', 'Total']);
  expect(after.Total).not.toBe(before.Total);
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
