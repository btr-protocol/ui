import { afterAll, beforeAll, expect, test } from 'bun:test';
import { options } from 'preact';
import { act, mount, useDom } from '../../test/dom';
import { MetricChart, type MetricSeriesSpec } from './MetricChart';
import { SeriesHover, type SeriesLink, useSeriesLink } from './SeriesHover';

useDom();

const T = 3_600_000;
const series: MetricSeriesSpec[] = ['a', 'b'].map((id, k) => ({
  id,
  label: id.toUpperCase(),
  type: 'area',
  stack: true,
  color: k ? '#00ff00' : '#ff0000',
  points: [1, 2, 3].map((i) => ({ t: i * T, v: i })),
}));

// Counts renders of the chart component itself (preact's per-component render hook).
let renders = 0;
type Hooked = typeof options & { __r?: (v: { type: unknown }) => void };
const hooked = options as Hooked;
const prevRender = hooked.__r;
beforeAll(() => {
  hooked.__r = (v) => {
    if (typeof v.type === 'function' && v.type.name === 'MetricChartView') renders++;
    prevRender?.(v);
  };
});
afterAll(() => {
  hooked.__r = prevRender;
});

let link: SeriesLink | null = null;
function Grab() {
  link = useSeriesLink();
  return null;
}

const view = (key: string) => (
  <SeriesHover key={key}>
    <Grab />
    <MetricChart id="link-test" title="Link test" series={series} height={200} />
  </SeriesHover>
);

test('a hover re-renders nothing; a hide re-renders the chart once, shows "Show all", and survives a remount', () => {
  const { host, unmount } = mount(view('one'));
  expect(renders).toBeGreaterThan(0);
  const legend = (id: string) => host.querySelector<HTMLButtonElement>(`button[data-series="${id}"]`)!;
  expect(legend('a').getAttribute('aria-pressed')).toBe('true');

  const before = renders;
  for (let i = 0; i < 30; i++) act(() => link!.set({ key: i % 2 ? 'a' : 'b' }, 'plot'));
  act(() => link!.set(null, 'plot'));
  expect(renders).toBe(before);

  act(() => legend('b').click());
  expect(legend('b').getAttribute('aria-pressed')).toBe('false');
  expect(host.textContent).toContain('Show all (1)');
  expect(renders).toBe(before + 1);

  // A remount (a new grid row link, as a tab switch makes) restores the chart's hidden set for the session.
  unmount();
  const again = mount(view('two'));
  const legend2 = (id: string) => again.host.querySelector<HTMLButtonElement>(`button[data-series="${id}"]`)!;
  expect(legend2('b').getAttribute('aria-pressed')).toBe('false');
  const showAll = [...again.host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Show all'))!;
  act(() => showAll.click());
  expect(legend2('b').getAttribute('aria-pressed')).toBe('true');
  expect(again.host.textContent).not.toContain('Show all');
  again.unmount();
});
