import { describe, expect, test } from 'bun:test';
import { act, mount, useDom } from '../../test/dom';
import { MARK_FILL } from './marks';
import { Sankey } from './Sankey';

useDom();

const L = [
  { id: 'USDC', label: 'USDC' },
  { id: 'WETH', label: 'WETH' },
];
const R = [
  { id: 'WETH', label: 'WETH' },
  { id: 'USDC', label: 'USDC' },
];
const links = [
  { id: 'a', from: 'USDC', to: 'WETH', value: 60 },
  { id: 'b', from: 'WETH', to: 'USDC', value: 40 },
];
const base = { left: L, right: R, links, width: 400, height: 200, label: 'Flows' };

/** Each ribbon's fill-opacity, keyed by its hit target id. Plain preact keeps the camelCase
 *  attribute; the app's preact/compat hyphenates it, so both spellings are read. */
const opacities = (host: HTMLElement) =>
  Object.fromEntries(
    [...host.querySelectorAll('path[fillOpacity], path[fill-opacity]')].map((p) => [
      p.closest('g')?.querySelector('[role="option"]')?.id,
      Number(p.getAttribute('fill-opacity') ?? p.getAttribute('fillOpacity')),
    ]),
  );

describe('Sankey hover', () => {
  test('a lit ribbon fades every other ribbon (driven from outside by `hovered`)', () => {
    const { host, unmount } = mount(<Sankey {...base} hovered="a" />);
    const o = opacities(host);
    expect(o['sk-a']).toBe(MARK_FILL.hover);
    expect(o['sk-b']).toBe(MARK_FILL.dim);
    unmount();
  });

  test('pointer hover fades the other ribbons and lights its own', () => {
    const { host, unmount } = mount(<Sankey {...base} />);
    expect(Object.values(opacities(host))).toEqual([MARK_FILL.idle, MARK_FILL.idle]);
    const hit = host.querySelector('#sk-b')!;
    act(() => {
      hit.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    });
    const o = opacities(host);
    expect(o['sk-b']).toBe(MARK_FILL.hover);
    expect(o['sk-a']).toBe(MARK_FILL.dim);
    act(() => {
      hit.dispatchEvent(Object.assign(new Event('pointerleave'), { pointerType: 'mouse' }));
    });
    expect(Object.values(opacities(host))).toEqual([MARK_FILL.idle, MARK_FILL.idle]);
    unmount();
  });

  test('a hovered id that no longer exists dims nothing', () => {
    const { host, unmount } = mount(<Sankey {...base} hovered="gone" />);
    expect(Object.values(opacities(host))).toEqual([MARK_FILL.idle, MARK_FILL.idle]);
    unmount();
  });
});
