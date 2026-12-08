// Sankey caller hooks: a side table lights a ribbon through `hovered`, and a click hands its event to `onToggle` (ctrl/cmd reads).
import { expect, test } from 'bun:test';
import { Sankey } from '../src/charts/Sankey';
import { MARK_FILL } from '../src/charts/marks';
import { mount, useDom } from './dom';

useDom();

const left = [
  { id: 'USDC', label: 'USDC' },
  { id: 'WETH', label: 'WETH' },
];
const right = [
  { id: 'WETH', label: 'WETH' },
  { id: 'USDC', label: 'USDC' },
];
const links = [
  { id: 'USDC>WETH', from: 'USDC', to: 'WETH', value: 60 },
  { id: 'WETH>USDC', from: 'WETH', to: 'USDC', value: 40 },
];
const plot = (props: Partial<Parameters<typeof Sankey>[0]> = {}) => (
  <Sankey left={left} right={right} links={links} width={400} height={200} label="Flows" {...props} />
);
// The ribbon fills are the paths without a role; the opacity attribute is spelled as the renderer emits it.
const lit = (host: HTMLElement) =>
  [...host.querySelectorAll('path:not([role])')].filter(
    (p) => Number(p.getAttribute('fill-opacity') ?? p.getAttribute('fillOpacity')) === MARK_FILL.hover,
  ).length;

test('hovered lights the named ribbon from outside, without a pointer', () => {
  const none = mount(plot());
  expect(lit(none.host)).toBe(0);
  none.unmount();
  const one = mount(plot({ hovered: 'WETH>USDC' }));
  expect(lit(one.host)).toBe(1);
  one.unmount();
});

test('a click passes its MouseEvent so the caller can read ctrl/cmd', () => {
  const calls: [string, MouseEvent | undefined][] = [];
  const { host, unmount } = mount(plot({ onToggle: (id, e) => calls.push([id, e]) }));
  const hit = host.querySelector<SVGPathElement>('[id="sk-USDC>WETH"]')!;
  hit.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  expect(calls.length).toBe(1);
  expect(calls[0]![0]).toBe('USDC>WETH');
  expect(calls[0]![1]?.ctrlKey).toBe(true);
  unmount();
});
