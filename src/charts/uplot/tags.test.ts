import { describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { useDom } from '../../../test/dom';
import { nudge, tags } from './tags';

useDom();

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

describe('axis tag chips', () => {
  // Draws a price line tagged in each series colour onto a recording canvas context.
  const draw = (color: string) => {
    const fills: string[] = [];
    const texts: string[] = [];
    let fill = '';
    const ctx = {
      set fillStyle(v: string) { fill = v; },
      get fillStyle() { return fill; },
      fillRect: () => fills.push(fill),
      fillText: () => texts.push(fill),
      measureText: (t: string) => ({ width: t.length * 6 }),
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, setLineDash() {},
    } as unknown as CanvasRenderingContext2D;
    const u = { ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: () => 50, series: [], data: [[]], cursor: {}, over: { addEventListener() {} } } as unknown as uPlot;
    (tags({ fmt: String, lines: () => [{ value: 1, color, axisTag: true }], crosshair: false, hLine: false, valueChip: false, timeChip: false }).hooks!.draw as (u: uPlot) => void)(u);
    return { fills, texts };
  };
  test.each(['#a85a00', '#e99339', '#2f6bd9'])('series colour %s is a stripe on a neutral chip; the text never takes it', (color) => {
    const { fills, texts } = draw(color);
    expect(fills).toHaveLength(2); // chip fill, then the stripe
    expect(fills[0]).not.toBe(color);
    expect(fills[1]).toBe(color);
    expect(texts).toHaveLength(1);
    expect(texts[0]).not.toBe(color);
  });
});
