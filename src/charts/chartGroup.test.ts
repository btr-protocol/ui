import { describe, expect, test } from 'bun:test';
import { joinChartGroup, padToGrid } from './chartGroup';

describe('chartGroup', () => {
  test('every member draws the same bar count on the union grid', () => {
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
});
