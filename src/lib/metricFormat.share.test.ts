import { expect, test } from 'bun:test';
import { DASH } from './metricPhase';
import { fmtShare } from './metricFormat';

test('fmtShare: the one percent law, dash unread, never subscript', () => {
  const cases: [number | null | undefined, string][] = [
    [65.9, '65.90%'],
    [0.912, '0.912%'],
    [0.0188, '0.0188%'],
    [0.01, '0.0100%'],
    [0.29, '0.290%'],
    [99.084, '99.08%'],
    [100, '100.00%'],
    [0, '0.00%'],
    [-0.5, '-0.500%'],
    [null, DASH],
    [undefined, DASH],
    [Number.NaN, DASH],
    [Infinity, DASH],
  ];
  for (const [v, want] of cases) expect(fmtShare(v)).toBe(want);
  for (const v of [1e-9, 3.5e-5, 0.00228, 12.345]) expect(fmtShare(v)).not.toMatch(/[₀-₉]/);
});
