import { describe, expect, test } from 'bun:test';
import { NO_VIEW, noteXWrite, pctBases, presentData, slid, viewX } from './paneX';

const xs = [100, 160, 220, 280];
const r = { min: 5, max: 7 };

describe('noteXWrite', () => {
  test('uPlot init before ready is not the user view', () => {
    expect(noteXWrite(NO_VIEW, false, false, { min: 100, max: 280 })).toBe(NO_VIEW);
  });

  test('our own write is not the user view', () => {
    expect(noteXWrite(NO_VIEW, true, true, r)).toBe(NO_VIEW);
  });

  test('a gesture or peer write after ready is the user view', () => {
    expect(noteXWrite(NO_VIEW, true, false, r)).toEqual({ touched: true, user: r });
  });
});

describe('viewX', () => {
  test('a rebuilt pane keeps the previous user zoom, not the grid window', () => {
    const v = { touched: true, user: r };
    expect(viewX(v, { from: 1_000, to: 2_000 }, xs)).toEqual(r);
  });

  test('an untouched rebuilt pane takes the grid window', () => {
    expect(viewX(NO_VIEW, { from: 1_000, to: 2_000 }, xs)).toEqual({ min: 1, max: 2 });
  });

  test('no window and no zoom falls back to the data extent', () => {
    expect(viewX(NO_VIEW, null, xs)).toEqual({ min: 100, max: 280 });
    expect(viewX(NO_VIEW, null, [100])).toBeNull();
  });

  test('init writes do not stop a rebuilt pane from taking the grid window', () => {
    const afterInit = noteXWrite(NO_VIEW, false, false, { min: 100, max: 280 });
    expect(viewX(afterInit, { from: 1_000, to: 2_000 }, xs)).toEqual({ min: 1, max: 2 });
  });
});

describe('presentData', () => {
  const data = [xs, [10, 0, null, 40]];

  test('log turns zero and negative values into gaps', () => {
    expect(presentData([xs, [10, 0, -3, 40]], 1, 0, 1e9)[1]).toEqual([10, null, null, 40]);
  });

  test('% change is against the first visible value of each series', () => {
    const out = presentData([xs, [10, 20, null, 40]], 2, 150, 300);
    expect(out[0]).toEqual(xs);
    expect(out[1]).toEqual([-0.5, 0, null, 1]); // base 20 (index 1, the first value inside [150, 300])
  });

  test('% change with a zero base draws nothing', () => {
    expect(presentData(data, 2, 150, 300)[1]).toEqual([null, null, null, null]);
  });

  test('linear passes values through', () => {
    expect(presentData(data, 0, 0, 1e9)[1]).toEqual([10, 0, null, 40]);
  });
});

describe('pctBases', () => {
  test('the base is the first visible value of each series', () => {
    expect(pctBases([xs, [10, 20, null, 40]], 150, 300)).toEqual([20]);
  });

  test('a window with no visible value has no base', () => {
    expect(pctBases([xs, [10, 20, null, 40]], 500, 600)).toEqual([null]);
  });

  test('a gap at the window start is skipped to the next visible value', () => {
    expect(pctBases([xs, [null, 20, 30, 40]], 100, 220)).toEqual([20]);
  });
});

describe('slid', () => {
  const w = { from: 1_000, to: 8_000 };
  test('the clock sliding the same window forward, or only its end, keeps the tab range', () => {
    expect(slid(w, w)).toBe(true);
    expect(slid(w, { from: 1_060, to: 8_060 })).toBe(true);
    expect(slid(w, { from: 1_000, to: 8_060 })).toBe(true);
    expect(slid(null, null)).toBe(true);
  });
  test('a new span, a backward or a span-long jump, or a range appearing is a new tab range', () => {
    expect(slid(w, { from: 2_000, to: 30_000 })).toBe(false);
    expect(slid(w, { from: 940, to: 7_940 })).toBe(false);
    expect(slid(w, { from: 8_000, to: 15_000 })).toBe(false);
    expect(slid(w, { from: 1_000, to: 7_000 })).toBe(false);
    expect(slid(null, w)).toBe(false);
  });
  test('a held start whose end grows before the clock reached the old end is a preset change, not the end following', () => {
    // 1w (hourly end) to all (daily end) at 5_000, both from inception: the old end 8_000 is still ahead of the clock.
    expect(slid(w, { from: 1_000, to: 20_000 }, 5_000)).toBe(false);
    // The minute tick past the old end ceils the same grain one step on: the zoom stays.
    expect(slid(w, { from: 1_000, to: 9_000 }, 8_001)).toBe(true);
    expect(slid(w, { from: 1_000, to: 8_000 }, 5_000)).toBe(true);
  });
});
