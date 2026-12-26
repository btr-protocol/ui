import { afterAll, beforeAll, expect, test } from 'bun:test';
import { options } from 'preact';
import { act, mount, useDom } from '../../test/dom';
import { useRef } from 'preact/hooks';
import { MetricChart, type MetricSeriesSpec } from './MetricChart';
import { SeriesHover, type SeriesLink, SeriesToggle, useLinkedRows, useSeriesLink } from './SeriesHover';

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

// Row keys differ from series ids (x1 -> X, y1 -> Y); z has no row key: its id is its row key.
const keyed: MetricSeriesSpec[] = [
  { ...series[0]!, id: 'x1', label: 'X1', rowKey: 'X' },
  { ...series[1]!, id: 'y1', label: 'Y1', rowKey: 'Y' },
  { ...series[1]!, id: 'z', label: 'Z', color: '#0000ff' },
];
function Linked() {
  link = useSeriesLink();
  const root = useRef<HTMLDivElement>(null);
  useLinkedRows(root);
  return (
    <div ref={root}>
      {['X', 'Y', 'z'].map((k) => (
        <p key={k} data-key={k}>
          <SeriesToggle seriesKey={k} label={k}>{k}</SeriesToggle>
        </p>
      ))}
    </div>
  );
}

test('legend and table share one key space: a legend solo shows in the table, a table hide then a legend solo solos', () => {
  const { host, unmount } = mount(
    <SeriesHover>
      <Linked />
      <MetricChart id="link-keys" title="Link keys" series={keyed} height={200} />
    </SeriesHover>,
  );
  const legend = (id: string) => host.querySelector<HTMLButtonElement>(`button[data-series="${id}"]`)!;
  const row = (k: string) => host.querySelector<HTMLElement>(`p[data-key="${k}"]`)!;
  const shown = () => ['x1', 'y1', 'z'].filter((id) => legend(id).getAttribute('aria-pressed') === 'true');
  const rowsShown = () => ['X', 'Y', 'z'].filter((k) => row(k).querySelector('button')!.getAttribute('aria-pressed') === 'true' && !row(k).hasAttribute('data-hidden'));
  const altClick = (el: HTMLElement) => act(() => void el.dispatchEvent(new MouseEvent('click', { altKey: true, bubbles: true, cancelable: true })));

  // Legend solo on x1: the table shows X only, in its toggles and its row marks.
  // Legend text is neutral (series colours fail 7:1 as text); the colour is the swatch.
  expect(legend('x1').style.color).toBe('');
  expect(legend('x1').classList.contains('text-fg-1')).toBe(true);
  expect(legend('x1').querySelector<HTMLElement>('[data-sw]')!.style.background).not.toBe('');
  altClick(legend('x1'));
  expect([...link!.hidden.value].sort()).toEqual(['Y', 'z']);
  expect(shown()).toEqual(['x1']);
  expect(rowsShown()).toEqual(['X']);
  // The table's toggle solos in the same space (no drawn prop: the chart's drawn keys).
  altClick(row('Y').querySelector('button')!);
  expect(shown()).toEqual(['y1']);
  expect(rowsShown()).toEqual(['Y']);
  act(() => link!.showAll());

  // Table hides X; a legend Alt-click on x1 (row key X != id x1) shows only x1, never hides everything.
  act(() => row('X').querySelector('button')!.click());
  expect(shown()).toEqual(['y1', 'z']);
  altClick(legend('x1'));
  expect(shown()).toEqual(['x1']);
  expect(rowsShown()).toEqual(['X']);
  altClick(legend('x1'));
  expect(shown()).toEqual(['x1', 'y1', 'z']);
  // A plain legend click hides by the row key too.
  act(() => legend('x1').click());
  expect([...link!.hidden.value]).toEqual(['X']);
  expect(rowsShown()).toEqual(['Y', 'z']);
  unmount();
});
