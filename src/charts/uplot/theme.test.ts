import { describe, expect, test } from 'bun:test';
import { crosshairTime, formatTick, groupGutter, logSplits, resetGutter, tickType } from './theme';

const utc = (iso: string) => Date.parse(iso) / 1000;

describe('uPlot time ticks', () => {
  test('granularity follows the UTC boundary: year, month, day, then clock', () => {
    expect(tickType(utc('2026-01-01T00:00:00Z'))).toBe(0);
    expect(tickType(utc('2026-03-01T00:00:00Z'))).toBe(1);
    expect(tickType(utc('2026-03-04T00:00:00Z'))).toBe(2);
    expect(tickType(utc('2026-03-04T12:17:00Z'))).toBe(3);
  });

  test('labels are UTC and carry the granularity', () => {
    expect(formatTick(utc('2026-01-01T00:00:00Z'))).toBe('2026');
    expect(formatTick(utc('2026-03-04T00:00:00Z'))).toBe('Mar 4');
    expect(formatTick(utc('2026-03-04T12:17:00Z'))).toBe('12:17');
    expect(crosshairTime(utc('2026-11-06T12:17:00Z'))).toBe('Nov 6, 12:17');
  });
});

describe('log value ticks', () => {
  test('1-2-5 steps inside the range when they fit the count', () => {
    expect(logSplits(2, 500, 10)).toEqual([2, 5, 10, 20, 50, 100, 200, 500]);
  });

  test('decades only when the 1-2-5 steps are too many, thinned to the count', () => {
    expect(logSplits(1, 100, 6)).toEqual([1, 10, 100]);
    expect(logSplits(1, 1000, 6)).toEqual([1, 10, 100, 1000]);
  });

  test('a span under a decade takes linear steps', () => {
    expect(logSplits(3, 7, 6)).toEqual([3, 4, 5, 6, 7]);
  });

  test('no ticks without a positive range', () => {
    expect(logSplits(0, 10, 6)).toEqual([]);
    expect(logSplits(10, 10, 6)).toEqual([]);
  });
});

describe('linked value gutters', () => {
  test('a group takes its widest member and only grows until a reset', () => {
    expect(groupGutter('g-grow', 44)).toBe(44);
    expect(groupGutter('g-grow', 70)).toBe(70);
    expect(groupGutter('g-grow', 50)).toBe(70);
    resetGutter('g-grow');
    expect(groupGutter('g-grow', 50)).toBe(50);
  });

  test('groups are independent', () => {
    expect(groupGutter('g-a', 80)).toBe(80);
    expect(groupGutter('g-b', 44)).toBe(44);
  });
});
