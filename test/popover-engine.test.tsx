import { expect, test } from 'bun:test';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import {
  ARROW,
  POPOVER_GAP,
  VIEWPORT_PAD,
  clampSpan,
  getArrowStyles,
  placePanel,
} from '../src/lib/positioning';
import { FloatingPanel, Popover, Tooltip } from '../src/ui/FloatingPanel';
import { InfoTip } from '../src/ui/InfoBox';
import { act, click, key, mount, useDom } from './dom';

useDom();

const rect = (left: number, top: number, w: number, h: number) =>
  ({ left, top, width: w, height: h, right: left + w, bottom: top + h, x: left, y: top }) as DOMRect;
const view = (w: number, h: number) => {
  window.innerWidth = w;
  window.innerHeight = h;
};
const inViewport = (p: { left: number; width: number }, vw: number) =>
  p.left >= VIEWPORT_PAD && p.left + p.width <= vw - VIEWPORT_PAD;

test('gap is POPOVER_GAP per side', () => {
  view(1000, 800);
  const t = rect(400, 400, 16, 16);
  const size = { w: 100, h: 50 };
  expect(placePanel(t, size, 'bottom').top).toBe(t.bottom + POPOVER_GAP);
  expect(placePanel(t, size, 'top').top).toBe(t.top - POPOVER_GAP - 50);
  expect(placePanel(t, size, 'right').left).toBe(t.right + POPOVER_GAP);
  expect(placePanel(t, size, 'left').left).toBe(t.left - POPOVER_GAP - 100);
});

test('right edge stays in viewport', () => {
  view(400, 700);
  const p = placePanel(rect(380, 300, 16, 16), { w: 300, h: 40 }, 'bottom');
  expect(inViewport({ left: p.left, width: 300 }, 400)).toBe(true);
  expect(p.side).toBe('bottom');
});

test('left edge flips right', () => {
  view(400, 700);
  const p = placePanel(rect(4, 300, 16, 16), { w: 300, h: 40 }, 'left');
  expect(p.side).toBe('right');
  expect(inViewport({ left: p.left, width: 300 }, 400)).toBe(true);
  expect(p.left).toBe(20 + POPOVER_GAP);
});

test('right edge flips left', () => {
  view(400, 700);
  const p = placePanel(rect(380, 300, 16, 16), { w: 300, h: 40 }, 'right');
  expect(p.side).toBe('left');
  expect(inViewport({ left: p.left, width: 300 }, 400)).toBe(true);
  expect(p.left).toBe(380 - POPOVER_GAP - 300);
});

test('bottom edge flips above', () => {
  view(400, 700);
  const t = rect(200, 680, 16, 16);
  const p = placePanel(t, { w: 120, h: 40 }, 'bottom');
  expect(p.side).toBe('top');
  expect(p.top).toBe(t.top - POPOVER_GAP - 40);
});

test('arrow kept inside the panel', () => {
  view(400, 700);
  // Trigger centre sits past the panel's right edge after clamping: the arrow pins to the corner inset.
  const p = placePanel(rect(380, 300, 16, 16), { w: 300, h: 40 }, 'bottom');
  expect(p.arrow).toBeGreaterThanOrEqual(12);
  expect(p.arrow).toBeLessThanOrEqual(300 - 12);
});

test('arrow offset styles', () => {
  expect(getArrowStyles('bottom', true, 40).left).toBe('40px');
  expect(getArrowStyles('left', true).top).toBe('50%');
});

test('controlled anchor places panel', async () => {
  view(1000, 800);
  const anchor = rect(100, 100, 20, 20);
  const { unmount } = mount(
    <FloatingPanel open anchor={anchor} side="bottom" content={<span>tip</span>}>
      <span>x</span>
    </FloatingPanel>,
  );
  await act(async () => {});
  const panel = document.querySelector('.floating-panel') as HTMLElement;
  expect(panel).not.toBeNull();
  expect(panel.style.top).toBe(`${anchor.bottom + POPOVER_GAP}px`);
  unmount();
});

test('clampSpan stays on screen', () => {
  expect(clampSpan(390, 100, 400)).toBe(400 - 100 - VIEWPORT_PAD);
  expect(clampSpan(-50, 100, 400)).toBe(VIEWPORT_PAD);
  expect(clampSpan(100, 100, 400)).toBe(100);
  expect(clampSpan(0, 500, 300)).toBe(VIEWPORT_PAD);
});

test('arrow stays within the gap', () => {
  expect(ARROW / 2).toBeLessThanOrEqual(POPOVER_GAP);
  expect(getArrowStyles('top').bottom).toBe(`${-ARROW / 2}px`);
  expect(getArrowStyles('left').right).toBe(`${-ARROW / 2}px`);
  expect(getArrowStyles('bottom').width).toBe(`${ARROW}px`);
});

test('render-prop child sees open', async () => {
  const seen: boolean[] = [];
  const { unmount } = mount(
    <FloatingPanel open content={<span>tip</span>}>
      {(o: boolean) => {
        seen.push(o);
        return <span>x</span>;
      }}
    </FloatingPanel>,
  );
  await act(async () => {});
  expect(seen.at(-1)).toBe(true);
  unmount();
});

test('interactive panel reading cap', async () => {
  const anchor = rect(100, 100, 20, 20);
  const { unmount } = mount(
    <FloatingPanel interactive open anchor={anchor} content={<a href="/x">link</a>}>
      <span>x</span>
    </FloatingPanel>,
  );
  await act(async () => {});
  const panel = document.querySelector('.floating-panel') as HTMLElement;
  expect(panel.style.maxWidth).toContain('18rem');
  unmount();
});

test('tooltip gets the reading cap and keeps wrapping', async () => {
  const { unmount } = mount(
    <Tooltip open anchor={rect(100, 100, 20, 20)} content={<span>a long terse label</span>}>
      <span>x</span>
    </Tooltip>,
  );
  await act(async () => {});
  const panel = document.querySelector('.floating-panel') as HTMLElement;
  expect(panel.style.maxWidth).toContain('18rem');
  expect(panel.className).not.toContain('nowrap');
  unmount();
});

test('controlled open: Escape is the caller\'s, not the panel\'s', async () => {
  const seen: string[] = [];
  const onBubble = (e: KeyboardEvent) => seen.push(e.key);
  window.addEventListener('keydown', onBubble);
  try {
    const { host, unmount } = mount(
      <FloatingPanel open mode="click" content={<span>tip</span>}>
        <button type="button">i</button>
      </FloatingPanel>,
    );
    await act(async () => {});
    // A trigger click flips only the internal state; the panel shows while `open` is true.
    click(host.querySelector('button')!);
    key(document.body, 'Escape');
    // Armed, the panel's window capture listener would eat Escape before this bubble listener.
    expect(seen).toEqual(['Escape']);
    expect(document.querySelector('.floating-panel')).not.toBeNull();
    unmount();
  } finally {
    window.removeEventListener('keydown', onBubble);
  }
});

test('popover without matchMedia', async () => {
  const saved = globalThis.matchMedia;
  Object.assign(globalThis, { matchMedia: undefined });
  try {
    const { host, unmount } = mount(
      <Popover content={<span>tip</span>}>
        <button type="button">i</button>
      </Popover>,
    );
    expect(host.querySelector('button')).not.toBeNull();
    unmount();
  } finally {
    Object.assign(globalThis, { matchMedia: saved });
  }
});

test('panel child rule is :where', async () => {
  // The bare require keeps the untyped preset module out of the type graph.
  const preset = require('../src/styles/tailwind.preset.js').default;
  const { css } = await postcss([
    tailwind({
      presets: [preset],
      corePlugins: { preflight: false },
      content: [{ raw: '<div class="floating-panel"></div>', extension: 'html' }],
    }),
  ]).process('@tailwind components;@tailwind utilities;', { from: undefined });
  // Zero specificity: a child's `max-w-72` beats the reset whatever the emitted order.
  expect(css).toMatch(/:where\(\.floating-panel\) \* \{[^}]*max-width:\s*100%/);
  expect(css).not.toContain('.floating-panel *');
  expect(css).toMatch(/\.floating-panel\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test('InfoTip anchor: self-center', () => {
  // A stretched wrapper put the ⓘ's gap 10 px lower (measured from the row's bottom, not the glyph).
  const tip = mount(<InfoTip label="About metric views" content="tip">Term</InfoTip>);
  expect(tip.host.querySelector('span')!.className).toContain('self-center');
  tip.unmount();
  // A sortable header (asChild) fills its cell: it keeps the stretch on purpose.
  const cell = mount(<FloatingPanel asChild mode="hover" content="tip">{() => <th>x</th>}</FloatingPanel>);
  expect(cell.host.querySelector('span')!.className).not.toContain('self-center');
  cell.unmount();
});

test('Tooltip anchor: no self-center', () => {
  // Only the InfoTip trigger is content-sized: a plain Tooltip keeps the align of the row it sits in.
  const tooltip = mount(<Tooltip content="tip"><button>x</button></Tooltip>);
  expect(tooltip.host.querySelector('span')!.className).not.toContain('self-center');
  tooltip.unmount();
});
