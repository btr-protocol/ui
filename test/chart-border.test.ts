import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { chartColors } from '../src/charts/colors';
import { useDom } from './dom';

useDom();

// Local CSS block/var parsing mirrors test/contrast.test.ts: the harness has no shared CSS-parser helper.
type RGBA = [number, number, number, number];
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const declsOf = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
function block(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  let from = 0;
  for (;;) {
    const at = css.indexOf(`\n${selector} {`, from - 1);
    const i = at < 0 && from === 0 && css.startsWith(`${selector} {`) ? 0 : at;
    if (i < 0) break;
    const open = css.indexOf('{', i);
    let d = 1;
    let j = open + 1;
    while (d) d += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0, j++;
    Object.assign(out, declsOf(css.slice(open + 1, j - 1)));
    from = j;
  }
  if (!Object.keys(out).length) throw new Error(`missing ${selector}`);
  return out;
}
function color(v: string, vars: Record<string, string>): RGBA {
  v = v.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) {
    if (!(ref[1] in vars)) throw new Error(`undefined ${ref[1]}`);
    return color(vars[ref[1]], vars);
  }
  if (v === 'transparent') return [0, 0, 0, 0];
  if (v[0] === '#') {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join('') : v.slice(1);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const rgb = v.match(/^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] / (rgb[5] ? 100 : 1) : 1];
  const mix = v.match(/^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/);
  if (mix) {
    const x = color(mix[1], vars);
    const y = color(mix[3], vars);
    const p = +mix[2] / 100;
    const a = x[3] * p + y[3] * (1 - p);
    return [0, 1, 2].map((i) => (x[i] * x[3] * p + y[i] * y[3] * (1 - p)) / a).concat(a) as RGBA;
  }
  throw new Error(`cannot parse ${v}`);
}
const over = (c: RGBA, bg: RGBA): RGBA => [
  c[0] * c[3] + bg[0] * (1 - c[3]),
  c[1] * c[3] + bg[1] * (1 - c[3]),
  c[2] * c[3] + bg[2] * (1 - c[3]),
  1,
];
const hex = (c: RGBA) =>
  `#${c.slice(0, 3).map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
/** Resolve a token var chain to its computed CSS value (vars substituted, no hex sampling). */
function expand(vars: Record<string, string>, value: string, depth = 0): string {
  if (depth > 12 || !value.includes('var(')) return value;
  return value.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
    expand(vars, vars[name] ?? '', depth + 1),
  );
}

test('real token chains compute chartBorder over bg-1 for root, light and high-contrast', () => {
  const tokens = strip(readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8'));
  const kit = strip(readFileSync(new URL('../src/styles/kit.css', import.meta.url), 'utf8'));
  const root = block(tokens, ':root');
  const light = { ...root, ...block(tokens, '.light') };
  const hcMatch = kit.match(/@media \(prefers-contrast: more\)\s*\{\s*:root:root\s*\{([^}]*)\}\s*\}/);
  expect(hcMatch).not.toBeNull();
  const hc = declsOf(hcMatch![1]!);
  const cases = {
    dark: root,
    light,
    'dark prefers-contrast': { ...root, ...hc },
    'light prefers-contrast': { ...light, ...hc },
  };
  const style = document.documentElement.style;
  for (const [name, vars] of Object.entries(cases)) {
    const borderCss = expand(vars, vars['--border-color']!);
    const bg1Css = expand(vars, vars['--bg-1']!);
    // Write the resolved CHAIN VALUE (rgba for HC), never the expected composited hex.
    style.setProperty('--border-color', borderCss);
    style.setProperty('--bg-1', bg1Css);
    const bg1 = color(bg1Css, vars);
    const expected = hex(over(color(borderCss, vars), [bg1[0], bg1[1], bg1[2], 1]));
    expect(chartColors().chartBorder, name).toBe(expected);
  }
});

test('plain hex and alpha values parse and composite over --bg-1', () => {
  const style = document.documentElement.style;
  style.setProperty('--bg-1', '#ffffff');
  style.setProperty('--border-color', '#112233');
  expect(chartColors().chartBorder).toBe('#112233');
  style.setProperty('--bg-1', '#000000');
  style.setProperty('--border-color', 'rgb(255 255 255 / 50%)');
  expect(chartColors().chartBorder).toBe('#808080');
});
