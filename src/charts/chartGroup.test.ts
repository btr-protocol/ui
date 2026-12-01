import { describe, expect, test } from 'bun:test';
import { joinChartGroup, padToGrid, windowGrid } from './chartGroup';

describe('chartGroup', () => {
  test('union grid fallback: every member draws the same bar count', () => {
    let regrids = 0;
    const a = joinChartGroup('t', { regrid: () => regrids++ });
    const b = joinChartGroup('t', { regrid: () => regrids++ });
    a.report([0, 60_000, 120_000]);
    const g = b.report([60_000, 180_000])!;
    expect(g.times).toEqual([0, 60, 120, 180]);
    expect(regrids).toBe(2);
    const pa = padToGrid([0, 60, 120].map((time) => ({ time, value: 1 })), g);
    const pb = padToGrid([60, 180].map((time) => ({ time, value: 1 })), g);
    expect(pa.map((d) => d.time)).toEqual(pb.map((d) => d.time));
    a.leave();
    expect(b.grid()!.times).toEqual([60, 180]);
    b.leave();
  });

  test('window grid is the domain: later data pads on the left, ticks and bars match', () => {
    const window = { from: 0, to: 300_000, barMs: 60_000 };
    const a = joinChartGroup('w', { regrid: () => {} });
    const b = joinChartGroup('w', { regrid: () => {} });
    // a starts at the window start, b 3 minutes later: different data extents.
    const ga = a.report([0, 60_000, 120_000, 180_000, 240_000, 300_000], window)!;
    const gb = b.report([180_000, 240_000, 300_000], window)!;
    expect(ga).toBe(gb);
    expect(ga.times).toEqual([0, 60, 120, 180, 240, 300]);
    expect(ga.barSec).toBe(60);
    // First data point is the first bucket of the domain, not b's first point.
    expect(ga.times[0]).toBe(0);
    const pa = padToGrid([0, 60, 120, 180, 240, 300].map((time) => ({ time, value: 1 })), ga);
    const pb = padToGrid([180, 240, 300].map((time) => ({ time, value: 1 })), gb);
    expect(pa.map((d) => d.time)).toEqual(pb.map((d) => d.time));
    expect(pb.slice(0, 3).every((d) => !('value' in d))).toBe(true);
    a.leave();
    b.leave();
  });

  test('windowGrid aligns to the bucket lattice and never follows data', () => {
    // 90 s buckets over a window that starts and ends mid-bucket: the bucket holding `from` (90 s)
    // is kept, the last bucket starts at 360 s and holds `to`.
    const g = windowGrid({ from: 95_000, to: 400_000, barMs: 90_000 })!;
    expect(g.times).toEqual([90, 180, 270, 360]);
    expect(g.barSec).toBe(90);
    expect(windowGrid({ from: 400_000, to: 95_000, barMs: 90_000 })).toBeNull();
    expect(windowGrid({ from: 0, to: 1000, barMs: 0 })).toBeNull();
  });
});
