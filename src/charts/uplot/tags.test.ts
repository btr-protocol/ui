import { describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { useDom } from '../../../test/dom';
import { nudge } from './tags';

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
  const draw = async (color: string) => {
    // Fresh theme + tags modules: the live-colour cache and its observer belong to whichever document loaded them first.
    for (const m of ['./theme', './tags']) delete require.cache[require.resolve(m)];
    const { tags } = await import('./tags');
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
  // Distinct sentinel tokens per theme: the chip must paint --bg-1 / --fg-0 as the live theme resolves them.
  const themes = { dark: { '--bg-1': '#101820', '--fg-0': '#f0f4f8' }, light: { '--bg-1': '#fafbfc', '--fg-0': '#0b1218' } };
  for (const [theme, tok] of Object.entries(themes))
    test.each(['#a85a00', '#e99339', '#2f6bd9'])(`${theme}: series colour %s is a stripe on a --bg-1 chip; the text is --fg-0`, async (color) => {
      const root = document.documentElement;
      root.className = theme;
      for (const [k, v] of Object.entries(tok)) root.style.setProperty(k, v);
      const { fills, texts } = await draw(color);
      expect(fills).toEqual([tok['--bg-1'], color]); // chip fill, then the stripe
      expect(texts).toEqual([tok['--fg-0']]);
    });
});

describe('value gutter with tags', () => {
  test('fits the chip, and drops the tick label under it', async () => {
    for (const m of ['./theme', './tags']) delete require.cache[require.resolve(m)];
    const { axisWidth, measure, valueAxis } = await import('./theme');
    const { tags } = await import('./tags');
    const u = { bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: (v: number) => v, series: [], data: [[1], [52]], over: { addEventListener() {} } } as unknown as uPlot;
    (tags({ fmt: (v) => `$${v}.00`, last: [{ idx: 1, color: '#111111' }] }).hooks!.init as (u: uPlot) => void)(u);
    const axis = valueAxis(String);
    const labels = (axis.values as (u: uPlot, s: number[]) => string[])(u, [0, 50, 100]);
    expect(labels).toEqual(['0', '', '100']);
    const width = (axis.size as (u: uPlot, v: string[]) => number)(u, labels);
    expect(width).toBe(axisWidth([], ['$52.00']));
    expect(width).toBeGreaterThanOrEqual(measure('$52.00') + 11);
  });
});

describe('last-value tags', () => {
  test('an 8px tick per series at its level, chips pushed apart', async () => {
    for (const m of ['./theme', './tags']) delete require.cache[require.resolve(m)];
    const { tags } = await import('./tags');
    const xs: number[] = [];
    const chipsAt: number[] = [];
    const ctx = {
      fillRect: (_x: number, y: number, w: number) => w > 3 && chipsAt.push(y),
      fillText() {},
      measureText: () => ({ width: 10 }),
      moveTo: (x: number) => xs.push(x),
      lineTo: (x: number) => xs.push(x),
      save() {}, restore() {}, beginPath() {}, stroke() {}, setLineDash() {},
    } as unknown as CanvasRenderingContext2D;
    const u = { ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: (v: number) => v, series: [], data: [[1], [50], [51]], cursor: {} } as unknown as uPlot;
    const last = [{ idx: 1, color: '#111111' }, { idx: 2, color: '#222222' }];
    (tags({ fmt: String, last, crosshair: false, hLine: false, valueChip: false, timeChip: false }).hooks!.draw as (u: uPlot) => void)(u);
    expect(xs).toEqual([92, 100, 92, 100]);
    expect(chipsAt[1]! - chipsAt[0]!).toBeGreaterThanOrEqual(14);
  });
});
