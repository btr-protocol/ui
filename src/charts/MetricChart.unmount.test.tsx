import { expect, test } from 'bun:test';
import { act, mount, useUPlotDom } from '../../test/dom';
import { MetricChart, type MetricSeriesSpec } from './MetricChart';
import { hoverTimeSignal } from './SeriesHover';
import { uplotLib } from './uplot/lib';

useUPlotDom();

const T = 3_600_000;
const series: MetricSeriesSpec[] = [{ id: 'a', label: 'A', type: 'area', color: '#ff0000', points: [1, 2, 3].map((i) => ({ t: i * T, v: i })) }];
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));

test('a chart unmounting while it owns the hover clears its group hover time', async () => {
  const sync = 'unmount-hover';
  const { unmount } = mount(<MetricChart id="unmount-hover" title="Unmount hover" syncId={sync} series={series} height={200} />);
  await settle();
  const u = uplotLib()!.sync(sync).plots[0]!;
  u.over.dispatchEvent(new PointerEvent('pointerenter'));
  u.setCursor({ left: 10, top: 10 });
  await settle();
  expect(hoverTimeSignal(sync).value).toBe(T);
  unmount();
  expect(hoverTimeSignal(sync).value).toBeNull();
});

test('unmounting clears the group time only while it is still this chart\'s, and tells the tab null', async () => {
  const sync = 'unmount-peer';
  const seen: (number | null)[] = [];
  const { unmount } = mount(<MetricChart id="unmount-peer" title="Unmount peer" syncId={sync} series={series} height={200} onHoverTime={(ms) => seen.push(ms)} />);
  await settle();
  const u = uplotLib()!.sync(sync).plots[0]!;
  u.over.dispatchEvent(new PointerEvent('pointerenter'));
  u.setCursor({ left: 10, top: 10 });
  await settle();
  expect(hoverTimeSignal(sync).value).toBe(T);
  expect(seen.at(-1)).toBe(T);
  // A peer of the group emits its own time since: this chart's unmount leaves it.
  hoverTimeSignal(sync).value = 2 * T;
  unmount();
  expect(hoverTimeSignal(sync).value).toBe(2 * T);
  expect(seen.at(-1)).toBeNull();
});
