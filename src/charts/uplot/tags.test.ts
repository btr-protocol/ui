import { describe, expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { useDom } from '../../../test/dom';
import { foldLastTags, lastTagCapacity, nudge } from './tags';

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

describe('value gutter with crowded all-zero series', () => {
  test('dropped tags leave the value axis tick labels untouched', async () => {
    for (const m of ['./theme', './tags']) delete require.cache[require.resolve(m)];
    const { axisChips, valueAxis } = await import('./theme');
    const { tags } = await import('./tags');
    const u = {
      bbox: { left: 0, top: 0, width: 100, height: 100 },
      valToPos: () => 50,
      series: [{}, ...Array.from({ length: 13 }, () => ({ show: true }))],
      data: [[1], ...Array.from({ length: 13 }, () => [0])],
      over: { addEventListener() {} },
    } as unknown as uPlot;
    const last = Array.from({ length: 13 }, (_, i) => ({ idx: i + 1, color: '#111111' }));
    (tags({ fmt: (v) => `${+(v * 100).toFixed(2)}%`, last }).hooks!.init as (u: uPlot) => void)(u);
    expect(axisChips.get(u)?.()).toEqual([]);
    const axis = valueAxis((v) => `${v}%`);
    const labels = (axis.values as (u: uPlot, s: number[]) => string[])(u, [0, 50, 100]);
    expect(labels).toEqual(['0%', '50%', '100%']);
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


describe('foldLastTags', () => {
  const pct = (v: number) => (v === 0 ? '0%' : `${+(v * 100).toFixed(2)}%`);
  const tag = (value: number, text = pct(value)) => ({ value, text });

  test('13 series flat at 0% and one at 7.69% draw one 0% chip and the 7.69% chip', () => {
    const items = [...Array.from({ length: 12 }, () => tag(0)), tag(0.0769)];
    expect(foldLastTags(items).map((x) => x.text)).toEqual(['0%', '7.69%']);
  });

  test('duplicate readings collapse only when value-epsilon AND formatted text both match', () => {
    const items = [tag(0.001, '0.10%'), tag(0.001, '0.10%'), tag(0.0014, '0.10%')];
    expect(foldLastTags(items).map((x) => x.value)).toEqual([0.001, 0.0014]);
    // Float noise around the same reading collapses; the same value in a different formatted text does not.
    expect(foldLastTags([tag(0, '0%'), tag(1e-16, '0%')]).map((x) => x.value)).toEqual([0]);
    expect(foldLastTags([tag(1, '1%'), tag(1, '$1')]).map((x) => x.text)).toEqual(['1%', '$1']);
  });

  test('all series at actual zero drop their tags entirely', () => {
    const items = Array.from({ length: 13 }, () => tag(0));
    expect(foldLastTags(items)).toEqual([]);
  });

  test('actual-zero detection, not text: a tiny non-zero reading that formats like zero is not dropped', () => {
    const tiny = [tag(0, '0%'), tag(0, '0%'), tag(0.0001, '0%'), tag(0.0002, '0%')];
    expect(foldLastTags(tiny).map((x) => x.value)).toEqual([0, 0.0001, 0.0002]);
    const allTiny = [tag(0.0001, '0%'), tag(0.0002, '0%'), tag(0.0003, '0%')];
    expect(foldLastTags(allTiny).map((x) => x.value)).toEqual([0.0001, 0.0002, 0.0003]);
  });

  test('a single zero series keeps its chip; only duplicate readings collapse', () => {
    expect(foldLastTags([tag(0)]).map((x) => x.text)).toEqual(['0%']);
    expect(foldLastTags([tag(0), tag(0)]).map((x) => x.text)).toEqual(['0%']);
  });

  test('capacity pins the extremes (max and min readings) and drops an actual-zero chip first', () => {
    const items = [tag(0), tag(0.01), tag(0.02), tag(0.03)];
    // max 3% and min 1% survive; zero is dropped first, then the middle reading is cut.
    expect(foldLastTags(items, 2).map((x) => x.text)).toEqual(['1%', '3%']);
    const zeroFirst = [tag(0), tag(0.01), tag(0.02)];
    expect(foldLastTags(zeroFirst, 2).map((x) => x.text)).toEqual(['1%', '2%']);
    // With room for both the extremes and the zero there is nothing to cut.
    expect(foldLastTags([tag(0), tag(0.01)], 2).map((x) => x.text)).toEqual(['0%', '1%']);
    // One slot: the highest reading survives.
    expect(foldLastTags([tag(0.01), tag(0.03), tag(0.02)], 1).map((x) => x.text)).toEqual(['3%']);
    expect(lastTagCapacity(87, 14)).toBe(6);
    expect(lastTagCapacity(10, 14)).toBe(1);
  });

  test('negative and positive extremes both survive the cap, in paint order', () => {
    const items = [tag(-0.05), tag(0.01), tag(0.02), tag(0.03)];
    expect(foldLastTags(items, 2).map((x) => x.value)).toEqual([-0.05, 0.03]);
  });

  test('the last series survives after max and min, then paint order fills', () => {
    const items = [tag(0.01), tag(0.02), tag(0.03), tag(0.015)];
    expect(foldLastTags(items, 3).map((x) => x.value)).toEqual([0.01, 0.03, 0.015]);
    expect(foldLastTags(items, 2).map((x) => x.value)).toEqual([0.01, 0.03]);
  });

  test('capacity <= 0 draws no chips', () => {
    expect(foldLastTags([tag(0.01), tag(0.02)], 0)).toEqual([]);
    expect(foldLastTags([tag(0.01), tag(0.02)], -3)).toEqual([]);
  });
});

describe('last-value tags on a crowded 13-series axis', () => {
  const draw = async (vals: number[], height = 230) => {
    for (const m of ['./theme', './tags']) delete require.cache[require.resolve(m)];
    const { tags } = await import('./tags');
    const chips: string[] = [];
    const ticks: string[] = [];
    const ctx = {
      fillRect: () => {},
      fillText: (t: string) => chips.push(t),
      measureText: (t: string) => ({ width: t.length * 6 }),
      moveTo: (x: number) => ticks.push(`m${x}`),
      lineTo: (x: number) => ticks.push(`l${x}`),
      save() {}, restore() {}, beginPath() {}, stroke() {}, setLineDash() {},
    } as unknown as CanvasRenderingContext2D;
    const data = [[1], ...vals.map((v) => [v])];
    const series = [{}, ...vals.map(() => ({ show: true }))];
    const u = {
      ctx,
      bbox: { left: 0, top: 0, width: 100, height },
      // linear 0..1 axis over the plot height
      valToPos: (v: number) => height - v * height,
      series,
      data,
      cursor: {},
      over: { addEventListener() {} },
    } as unknown as uPlot;
    const last = vals.map((_, i) => ({ idx: i + 1, color: `#00000${i % 10}` }));
    const fmt = (v: number) => (v === 0 ? '0%' : `${+(v * 100).toFixed(2)}%`);
    (tags({ fmt, last, crosshair: false, hLine: false, valueChip: false, timeChip: false }).hooks!.draw as (u: uPlot) => void)(u);
    return { chips, ticks };
  };

  test('fixture: 12x 0% + 1x 7.69% draws 2 chips and 2 ticks, never 13 stacked', async () => {
    const { chips, ticks } = await draw(Array.from({ length: 12 }, () => 0).concat(0.0769));
    expect(chips).toEqual(['0%', '7.69%']);
    expect(ticks).toHaveLength(4); // two 8px ticks = 4 endpoints
  });

  test('all-zero 13 series draw no chips at all', async () => {
    const { chips, ticks } = await draw(Array.from({ length: 13 }, () => 0));
    expect(chips).toEqual([]);
    expect(ticks).toEqual([]);
  });

  test('distinct readings are capped to the plot height so no two chips overlap', async () => {
    const vals = Array.from({ length: 13 }, (_, i) => (i + 1) / 13);
    const { chips } = await draw(vals, 87);
    expect(chips.length).toBeLessThanOrEqual(lastTagCapacity(87, 14));
    expect(chips.length).toBeGreaterThan(0);
  });
});
