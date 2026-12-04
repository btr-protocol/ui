import { describe, expect, test } from 'bun:test';
import { type MetricPaneSpec, type MetricSeriesSpec, fitRange, nonNegative, scaleRule, zeroCentre } from './metricChartMath';

const line = (vs: (number | null)[], extra: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id: 'a',
  label: 'A',
  type: 'line',
  color: '#ffffff',
  points: vs.map((v, i) => ({ t: i * 60_000, v })),
  ...extra,
});
const pane: MetricPaneSpec = {};

describe('nonNegative', () => {
  test('floors only a series that never dips below zero', () => {
    expect(nonNegative(line([0, 1, null, 3]).points)).toBe(true);
    expect(nonNegative(line([0, -1]).points)).toBe(false);
    expect(nonNegative(line([null, null]).points)).toBe(false);
  });
});

describe('fitRange', () => {
  test('a non-negative area opens at zero, with the TVLC margins', () => {
    const r = fitRange(10, 20, scaleRule([line([10, 20], { type: 'area' })], pane, 'y'));
    expect(r.min).toBeCloseTo(0 - 20 * 0.02, 9);
    expect(r.max).toBeCloseTo(20 + 20 * 0.12, 9);
  });

  test('a line with its own minimum keeps it (no zero floor)', () => {
    const r = fitRange(95, 100, scaleRule([line([95, 100])], pane, 'y'));
    expect(r.min).toBeGreaterThan(90);
  });

  test('bounds clamp the window so one outlier cannot own the axis', () => {
    const r = fitRange(-83, 5, scaleRule([line([-83, 5])], { bounds: [-10, 10] }, 'y'));
    expect(r.min).toBeGreaterThanOrEqual(-10 - 20 * 0.08 - 1e-9);
    expect(r.max).toBeLessThanOrEqual(10);
  });

  test('all zeros is a unit band, never a sliver', () => {
    expect(fitRange(0, 0, scaleRule([line([0, 0], { type: 'area' })], pane, 'y'))).toEqual({ min: 0, max: 1 });
  });

  test('zero-centred is symmetric around 0 on both margins', () => {
    const r = fitRange(-4, 1, scaleRule([line([-4, 1])], { zeroCentred: true }, 'y'));
    expect(r.min).toBeCloseTo(-r.max, 9);
  });
});

describe('fitRange on a log axis', () => {
  test('multiplicative margins, no additive span', () => {
    const r = fitRange(1, 100, scaleRule([line([1, 100])], pane, 'y', true));
    expect(r.min).toBeCloseTo(1 / 1.02, 9);
    expect(r.max).toBeCloseTo(100 * 1.12, 9);
  });

  test('a zero-based area keeps no zero floor on a log axis', () => {
    const r = fitRange(10, 20, scaleRule([line([10, 20], { type: 'area' })], pane, 'y', true));
    expect(r.min).toBeGreaterThan(0);
    expect(r.min).toBeCloseTo(10 / 1.02, 9);
  });

  test('a small low value with a wide span never yields a non-positive min', () => {
    const r = fitRange(0.001, 1000, scaleRule([line([0.001, 1000])], pane, 'y', true));
    expect(r.min).toBeGreaterThan(0);
    expect(r.max).toBeGreaterThan(r.min);
  });

  test('a bound below zero cannot drag the log floor under zero', () => {
    const r = fitRange(2, 50, scaleRule([line([2, 50])], { bounds: [-5, 100] }, 'y', true));
    expect(r.min).toBeGreaterThan(0);
  });

  test('a linear pane is unchanged by the log flag being off', () => {
    const r = fitRange(10, 20, scaleRule([line([10, 20], { type: 'area' })], pane, 'y', false));
    expect(r.min).toBeCloseTo(0 - 20 * 0.02, 9);
  });
});

test('zeroCentre holds the larger magnitude on both sides; flat zero is a unit band', () => {
  expect(zeroCentre(-3, 1)).toEqual([-3, 3]);
  expect(zeroCentre(0, 0)).toEqual([-1, 1]);
});
