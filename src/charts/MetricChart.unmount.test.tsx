import { afterAll, beforeAll, expect, test } from 'bun:test';
import { act, mount, useDom } from '../../test/dom';
import { MetricChart, type MetricSeriesSpec } from './MetricChart';
import { hoverTimeSignal } from './SeriesHover';
import { loadUPlot, uplotLib } from './uplot/lib';

useDom();

// A real uPlot under happy-dom: a box for the host and an inert 2D context (restored after the DOM is gone, so the
// prototypes are captured here).
const restore: (() => void)[] = [];
beforeAll(async () => {
  await loadUPlot();
  const el = HTMLElement.prototype;
  for (const k of ['clientWidth', 'clientHeight'] as const) {
    const d = Object.getOwnPropertyDescriptor(el, k);
    Object.defineProperty(el, k, { configurable: true, get: () => (k === 'clientWidth' ? 400 : 200) });
    restore.push(() => (d ? Object.defineProperty(el, k, d) : delete (el as Partial<HTMLElement>)[k]));
  }
  const ctx: object = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : k === 'measureText' ? () => ({ width: 0 }) : () => ctx),
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  const g = globalThis as { Path2D?: unknown };
  const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown };
  const [path2d, getContext] = [g.Path2D, proto.getContext];
  g.Path2D = class {
    moveTo() {}
    lineTo() {}
    rect() {}
    arc() {}
    closePath() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    addPath() {}
  };
  proto.getContext = function (this: HTMLCanvasElement) {
    (ctx as { canvas?: unknown }).canvas = this;
    return ctx;
  };
  restore.push(() => {
    g.Path2D = path2d;
    proto.getContext = getContext;
  });
});
afterAll(() => {
  for (const r of restore.reverse()) r();
});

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
