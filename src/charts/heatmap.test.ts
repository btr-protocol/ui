import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { arcs, heatDomain, heatFill, heatInk, heatStyle, heatTone, ringPath, seriesCss } from './heatmapMath';
import { formatter } from './metricChartMath';

describe('heat scale', () => {
  test('diverging domain is symmetric about 0 and skips gaps', () => {
    expect(heatDomain([[-0.2, null], [0.5, Number.NaN]], true)).toEqual({ min: -0.5, max: 0.5 });
    expect(heatDomain([[null]], true)).toEqual({ min: 0, max: 1 });
  });
  test('tone follows the sign, share the magnitude', () => {
    const d = { min: -1, max: 1 };
    expect(heatTone(0.5, d, true)).toEqual({ tone: '--green', share: 0.2 });
    expect(heatTone(-1, d, true)?.tone).toBe('--red');
    expect(heatTone(null, d, true)).toBeNull();
    expect(heatTone(1, { min: 0, max: 1 }, false)?.tone).toBe('--orange');
  });
});

describe('doughnut', () => {
  test('arcs cover one turn in order and drop non-positive slices', () => {
    const a = arcs([{ id: 'a', label: 'A', value: 3 }, { id: 'b', label: 'B', value: 0 }, { id: 'c', label: 'C', value: 1 }]);
    expect(a.map((x) => x.id)).toEqual(['a', 'c']);
    expect(a[0].share).toBe(0.75);
    expect(a[1].to).toBeCloseTo(1, 12);
  });
  test('a full ring still draws (no zero-length arc)', () => {
    expect(ringPath(0, 1, 50, 30)).toContain('A50 50 0 1 1');
  });
  test('series colours: tokens first, mixed laps after', () => {
    expect(seriesCss(0)).toBe('var(--series-1)');
    expect(seriesCss(16)).toContain('color-mix');
    expect(seriesCss(16)).not.toBe(seriesCss(32));
  });
});

describe('formatters', () => {
  test('multiple format', () => {
    expect(formatter('multiple')(2.5)).toBe('2.5x');
    expect(formatter('multiple')(12.34)).toBe('12.3x');
    for (const v of [NaN, Infinity, -Infinity]) expect(formatter('multiple')(v)).toBe(formatter('compact')(v));
  });
});

// Contrast check on the real output: the heat functions' CSS strings are resolved against the palette parsed from
// styles/tokens.css (`:root`, then `.light`), so the test follows the tokens rather than a copy of them.
const CSS = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = (block: RegExp): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [, body] of CSS.matchAll(block)) for (const [, k, v] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[k] = v.trim();
  return out;
};
const DARK = tokens(/:root\s*\{([^}]*)\}/g);
const THEMES = { dark: DARK, light: { ...DARK, ...tokens(/\.light\s*\{([^}]*)\}/g) } };

/** Opaque sRGB triple of a token-resolved CSS colour: #hex, var(--x) or color-mix(in srgb, a p%, b). Throws on anything else. */
function rgb(expr: string, p: Record<string, string>): number[] {
  const e = expr.trim();
  const v = /^var\(--([\w-]+)\)$/.exec(e);
  if (v) return rgb(p[v[1]!] ?? '', p);
  if (/^#[0-9a-f]{6}$/i.test(e)) return [1, 3, 5].map((i) => Number.parseInt(e.slice(i, i + 2), 16));
  const mix = /^color-mix\(in srgb,(.*)\)$/.exec(e);
  if (!mix) throw new Error(`unresolved colour: ${e}`);
  const parts = splitTop(mix[1]!);
  const [a, b] = parts.map((s) => /^(.+?)\s+(\d+(?:\.\d+)?)%$/.exec(s.trim()));
  const pa = a ? Number(a[2]) : 100 - (b ? Number(b[2]) : 50);
  const pb = b ? Number(b[2]) : 100 - pa;
  const ca = rgb(a ? a[1]! : parts[0]!, p);
  const cb = rgb(b ? b[1]! : parts[1]!, p);
  return ca.map((x, i) => (x * pa + cb[i]! * pb) / (pa + pb));
}
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    cur += ch;
    if (ch === ',' && depth === 0) {
      out.push(cur.slice(0, -1));
      cur = '';
    }
  }
  return [...out, cur];
}
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const steps = Array.from({ length: 21 }, (_, i) => i / 20);

describe('heat text', () => {
  const diverging = { min: -1, max: 1 };
  test('every cell text clears 4.5:1 on its fill, in light and dark, across the scale', () => {
    for (const [name, p] of Object.entries(THEMES))
      for (const s of steps.slice(1))
        for (const v of [s, -s]) {
          const t = heatTone(v, diverging, true);
          const ratio = contrast(rgb(heatFill(t)!, p), rgb(heatInk(t), p));
          expect([name, v, ratio >= 4.5]).toEqual([name, v, true]);
        }
    for (const [name, p] of Object.entries(THEMES))
      for (const s of steps.slice(1)) {
        const t = heatTone(s, { min: 0, max: 1 }, false);
        expect([name, contrast(rgb(heatFill(t)!, p), rgb(heatInk(t), p)) >= 4.5]).toEqual([name, true]);
      }
  });
  test('sign symmetry: same intensity, the sign picks the hue token only', () => {
    const pct = (s: string) => /(\d+)%/.exec(s)![1];
    for (const s of steps.slice(1)) {
      const up = heatInk(heatTone(s, diverging, true));
      const down = heatInk(heatTone(-s, diverging, true));
      expect(pct(up)).toBe(pct(down));
      expect(up).toContain('--fg-success');
      expect(down).toContain('--fg-error');
    }
  });
  test('zero and no data are muted, and the fill stays subdued', () => {
    expect(heatInk(heatTone(0, diverging, true))).toBe('var(--fg-2)');
    expect(heatInk(heatTone(null, diverging, true))).toBe('var(--fg-2)');
    expect(heatTone(1, diverging, true)?.share).toBeLessThanOrEqual(0.4);
    expect(heatStyle(heatTone(null, diverging, true))).toBeUndefined();
  });
});
