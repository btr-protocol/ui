import { expect, test } from 'bun:test';
import { POPOVER_GAP, VIEWPORT_PAD, getArrowStyles, placePanel } from '../src/lib/positioning';
import { FloatingPanel } from '../src/ui/FloatingPanel';
import { act, mount, useDom } from './dom';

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
