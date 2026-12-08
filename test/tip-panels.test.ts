import { expect, test } from 'bun:test';
import { PANEL_FIT, VIEWPORT_PAD } from '../src/lib/positioning';
import { TIP_PANEL_LG, TIP_PANEL_MD, TIP_PANEL_MD_PY, TIP_PANEL_SM, TIP_PANEL_SM_RELAXED } from '../src/ui/classes';
import { READING_WIDTH } from '../src/ui/FloatingPanel';

const tips = { TIP_PANEL_SM, TIP_PANEL_SM_RELAXED, TIP_PANEL_MD, TIP_PANEL_MD_PY, TIP_PANEL_LG };

test('tip panels: fit their text, no fixed width', () => {
  for (const [name, cls] of Object.entries(tips)) {
    const words = cls.split(' ');
    expect(words.filter((c) => /^w-\d/.test(c)), name).toEqual([]);
    expect(words, name).toContain('w-fit');
  }
});

test('tip panels: capped at the reading line and the viewport pad', () => {
  // PANEL_FIT is `calc(100vw - 16px)`; a Tailwind arbitrary value spells its spaces as `_`.
  expect(PANEL_FIT).toBe(`calc(100vw - ${2 * VIEWPORT_PAD}px)`);
  const cap = `max-w-[min(${READING_WIDTH},calc(100vw_-_${2 * VIEWPORT_PAD}px))]`;
  for (const [name, cls] of Object.entries(tips)) expect(cls, name).toContain(cap);
});

test('tip panels keep the tip body type', () => {
  for (const cls of Object.values(tips)) expect(cls).toContain('whitespace-normal text-xs');
});
