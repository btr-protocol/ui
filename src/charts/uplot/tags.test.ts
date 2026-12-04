import { describe, expect, test } from 'bun:test';
import { nudge } from './tags';

describe('nudge', () => {
  test('chips that would overlap are pushed apart, order kept', () => {
    const ys = nudge([100, 102, 300], 14, 0, 400);
    expect(ys[1]! - ys[0]!).toBeGreaterThanOrEqual(14);
    expect(ys[2]).toBe(300);
  });

  test('a stack at the bottom edge is pulled back inside the plot', () => {
    const ys = nudge([395, 396, 397], 14, 0, 400);
    expect(Math.max(...ys)).toBeLessThanOrEqual(400);
    expect(new Set(ys).size).toBe(3);
  });
});
