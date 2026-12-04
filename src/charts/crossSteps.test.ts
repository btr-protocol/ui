import { describe, expect, test } from 'bun:test';
import { MAX_X_CROSSES, crossTimes, niceYStep, ticksOf, yTicks } from './crossSteps';

const H = 3_600_000;
const D = 86_400_000;
const utc = (iso: string) => Date.parse(iso);

describe('crossTimes: the x step per span', () => {
  test('24h gets every 3h, on the UTC hour', () => {
    const from = utc('2026-11-30T00:00:00Z');
    const r = crossTimes(from, from + 24 * H);
    expect(r.step).toBe('3h');
    expect(r.times.length).toBeLessThanOrEqual(MAX_X_CROSSES);
    for (const t of r.times) expect(t % (3 * 3600)).toBe(0);
  });

  test('7d gets daily crosses at 00:00 UTC', () => {
    const from = utc('2026-11-25T10:00:00Z');
    const r = crossTimes(from, from + 7 * D);
    expect(r.step).toBe('1d');
    expect(r.times.length).toBeGreaterThanOrEqual(6);
    for (const t of r.times) expect(t % 86_400).toBe(0);
  });

  test('30d gets weekly crosses on Mondays (00:00 UTC)', () => {
    const from = utc('2026-11-01T00:00:00Z');
    const r = crossTimes(from, from + 30 * D);
    expect(r.step).toBe('1w');
    expect(r.times.length).toBeGreaterThanOrEqual(3);
    for (const t of r.times) {
      expect(new Date(t * 1000).getUTCDay()).toBe(1);
      expect(t % 86_400).toBe(0);
    }
  });

  test('a year gets monthly crosses on the 1st', () => {
    const from = utc('2026-01-02T00:00:00Z');
    const r = crossTimes(from, utc('2026-12-31T00:00:00Z'));
    expect(r.step).toBe('1mo');
    expect(r.times.length).toBe(11);
    for (const t of r.times) expect(new Date(t * 1000).getUTCDate()).toBe(1);
  });

  test('a multi-year (All) window stays within the cap: quarterly, then yearly beyond', () => {
    const from = utc('2023-01-02T00:00:00Z');
    const r = crossTimes(from, utc('2025-12-31T00:00:00Z'));
    expect(r.step).toBe('3mo');
    expect(r.times.length).toBe(11);
    expect(r.times.length).toBeLessThanOrEqual(MAX_X_CROSSES);
    for (const t of r.times) expect([0, 3, 6, 9]).toContain(new Date(t * 1000).getUTCMonth());
  });

  test('the same window gives the same times (every chart of a group shares them)', () => {
    const from = utc('2026-11-25T00:00:00Z');
    const to = from + 7 * D;
    expect(crossTimes(from, to)).toEqual(crossTimes(from, to));
  });
});

describe('niceYStep and yTicks: about four to six price crosses', () => {
  test('a range of 10 takes a step of 2 (five crosses)', () => {
    expect(niceYStep(10)).toBe(2);
    expect(yTicks(0.3, 9.7)).toEqual([2, 4, 6, 8]);
  });

  test('ranges of any decade keep the count near five', () => {
    for (const range of [0.04, 0.3, 1, 3, 12, 40, 250, 9_000]) {
      const n = yTicks(0, range).length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
    }
  });

  test('a degenerate range has no step and no crosses', () => {
    expect(niceYStep(0)).toBe(0);
    expect(yTicks(5, 5)).toEqual([]);
  });

  test('a window of more than three years falls to yearly crosses', () => {
    const r = crossTimes(utc('2019-01-02T00:00:00Z'), utc('2026-06-01T00:00:00Z'));
    expect(r.step).toBe('1y');
    expect(r.times.length).toBeLessThanOrEqual(MAX_X_CROSSES);
  });
});

describe('ticksOf and the long spans', () => {
  test('ticksOf stops once it holds more than the cap (a dense step over a long span is not built out)', () => {
    const from = Date.parse('2000-01-01T00:00:00Z') / 1000;
    const to = Date.parse('2100-01-01T00:00:00Z') / 1000;
    const hourly = ticksOf({ label: '1h', hours: 1 }, from, to, MAX_X_CROSSES);
    expect(hourly.length).toBe(MAX_X_CROSSES + 1);
  });

  test('a span of 13 years falls to whole-year multiples: never zero crosses', () => {
    const r = crossTimes(utc('2010-03-01T00:00:00Z'), utc('2023-03-01T00:00:00Z'));
    expect(r.times.length).toBeGreaterThan(0);
    expect(r.times.length).toBeLessThanOrEqual(MAX_X_CROSSES);
    for (const t of r.times) {
      const d = new Date(t * 1000);
      expect(d.getUTCMonth()).toBe(0);
      expect(d.getUTCDate()).toBe(1);
    }
  });

  test('a 30-year span gets 5-year crosses on Jan 1 of multiples of five', () => {
    const r = crossTimes(utc('2000-01-02T00:00:00Z'), utc('2030-01-01T00:00:00Z'));
    expect(r.step).toBe('5y');
    expect(r.times.length).toBeGreaterThan(0);
    for (const t of r.times) expect(new Date(t * 1000).getUTCFullYear() % 5).toBe(0);
  });

  test('an enormous span still gets crosses (never zero)', () => {
    const r = crossTimes(utc('1900-01-02T00:00:00Z'), utc('2900-01-01T00:00:00Z'));
    expect(r.times.length).toBeGreaterThan(0);
    expect(r.times.length).toBeLessThanOrEqual(MAX_X_CROSSES);
  });
});
