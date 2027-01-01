// WCAG contrast of the theme token pairs, computed from src/styles/tokens.css itself (no hand-copied numbers).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Declarations of every top-level block whose selector is exactly `sel`. */
function decls(sel: string): Record<string, string> {
  const out: Record<string, string> = {};
  let from = 0;
  for (;;) {
    const at = css.indexOf(`\n${sel} {`, from - 1);
    const i = at < 0 && from === 0 && css.startsWith(`${sel} {`) ? 0 : at;
    if (i < 0) break;
    const open = css.indexOf('{', i);
    let d = 1, j = open + 1;
    while (d) d += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0, j++;
    for (const m of css.slice(open + 1, j - 1).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
    from = j;
  }
  return out;
}
const dark = decls(':root');
const lightOwn = decls('.light');
const light = { ...dark, ...lightOwn };

type RGBA = [number, number, number, number];
function resolve(v: string, vars: Record<string, string>): RGBA {
  v = v.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) {
    if (!(ref[1] in vars)) throw new Error(`undefined ${ref[1]}`);
    return resolve(vars[ref[1]], vars);
  }
  if (v[0] === '#') {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join('') : v.slice(1);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const rgb = v.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+)%)?\s*\)$/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] / 100 : 1];
  const mix = v.match(/^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/);
  if (mix) {
    // premultiplied alpha, as CSS does
    const x = resolve(mix[1], vars), y = resolve(mix[3], vars), p = +mix[2] / 100;
    const a = x[3] * p + y[3] * (1 - p);
    const c = (i: number) => (x[i] * x[3] * p + y[i] * y[3] * (1 - p)) / a;
    return [c(0), c(1), c(2), a];
  }
  if (v === 'transparent') return [0, 0, 0, 0];
  throw new Error(`cannot resolve ${v}`);
}
const over = (c: RGBA, bg: number[]): number[] => [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3]));
const lum = (c: number[]) => c.reduce((s, x, i) => { x /= 255; return s + (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]; }, 0);
/** `bg` is a token, or `--glass@--bg-2` = a translucent token painted over another surface (default --bg-0). */
function ratio(vars: Record<string, string>, fg: string, bg: string): number {
  const [top, under = '--bg-0'] = bg.split('@');
  const b = over(resolve(`var(${top})`, vars), over(resolve(`var(${under})`, vars), [255, 255, 255]));
  const f = over(resolve(`var(${fg})`, vars), b);
  const [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// WCAG AAA, unrounded: text >= 7, non-text (control borders, focus, series, brand mark) >= 3, on every surface it can sit on.
const SURF = ['--bg-0', '--bg-1', '--bg-2', '--bg-3', '--bg-4', '--glass', '--glass@--bg-2'];
const TINT = ['--bg-green', '--bg-red', '--bg-orange', '--bg-blue'];
const TEXT = ['--fg-0', '--fg-1', '--fg-2', '--fg-3-text', '--chart-text', '--fg-success', '--fg-error', '--fg-warning', '--fg-info', '--fg-violet', '--fg-primary', '--fg-secondary'];
const SERIES = Array.from({ length: 16 }, (_, i) => `--series-${i + 1}`);
/** [min ratio, foregrounds, backgrounds] */
const MATRIX: [number, string[], string[]][] = [
  [7, TEXT, [...SURF, ...TINT]],
  [7, ['--fg-0', '--chart-text'], ['--bg-1', '--bg-2']], // axis chip text (charts/uplot/tags.ts): neutral fill, never the series colour
  [7, ['--black'], ['--primary']],
  [7, ['--white'], ['--red-solid']],
  [7, ['--wallet-tile-fg'], ['--wallet-tile-bg']],
  [3, ['--line-ui', '--focus', '--border-color-primary', '--fg-3'], [...SURF, ...TINT]],
  [3, [...SERIES, '--brand-safe', '--focus'], ['--bg-0', '--bg-1']], // chip stripe / rule colours (the raw --primary swatch is not one: 2.1:1 on light)
];
for (const [name, vars] of Object.entries({ dark, light }))
  test(`${name}: AAA contrast matrix`, () => {
    for (const [min, fgs, bgs] of MATRIX)
      for (const fg of fgs) for (const bg of bgs) expect(ratio(vars, fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
  });
test('light canvas is a soft stone off-white (no glare), raised surfaces are lighter than the canvas', () => {
  expect(light['--paper']).toMatch(/^#(e[c-f]|f[0-4])/i);
  expect(light['--paper']).not.toMatch(/^#f(a|b|c|d|e|f)/i);
  const [c, r] = [resolve('var(--bg-0)', light), resolve('var(--bg-1)', light)];
  expect(lum(r.slice(0, 3))).toBeGreaterThan(lum(c.slice(0, 3)));
});
test('overlay surfaces (floating panel, select popover, modal card, footer sheet, toast) draw the quiet --border-overlay hairline, never the 3:1 --line-ui control line', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  expect(src('styles/tailwind.preset.js')).toMatch(/'\.floating-panel': \{[^}]*border: '1px solid var\(--border-overlay\)'/);
  for (const [f, re] of [['ui/Select.tsx', /fixed z-dropdown[^"]*border border-overlay /], ['ui/BaseModal.tsx', /'surface fixed [^']*border border-overlay /], ['layout/Footer.tsx', /absolute bottom-full[^"]*border border-overlay /], ['ui/Feedback.tsx', /'surface pointer-events-auto[^']*border border-overlay/]] as const)
    expect(src(f), f).toMatch(re);
  // The strong edge token --line-ui stays >= 3:1 for focus / hover / active; the resting border
  // hairline is quiet on every surface (dark translucent fg-3 mix, light opaque warm grey; the
  // canvas chart parser composites alpha over --bg-1).
  expect(dark['--border-width']).toBe('1px');
  // Parse the .light block itself: it either inherits the root 1px or declares 1px, never fractional.
  expect(lightOwn['--border-width'] ?? dark['--border-width']).toBe('1px');
  expect(light['--border-width']).toBe('1px');
  // Quiet hairline: >= 1.15:1 and <= 1.6:1 on EVERY surface (bg-0..bg-4, glass, glass over bg-2),
  // average <= 1.5 (no average-only hiding). Dark is translucent and must composite; light opaque.
  for (const [name, vars] of Object.entries({ dark, light })) {
    for (const s of SURF) expect(ratio(vars, '--line-ui', s), `${name} --line-ui on ${s}`).toBeGreaterThanOrEqual(3);
    const alpha = resolve('var(--border-overlay)', vars)[3];
    if (name === 'dark') expect(alpha, 'dark --border-overlay alpha').toBeGreaterThan(0);
    else expect(alpha, 'light --border-overlay alpha').toBe(1);
    const quiet = SURF.map((s) => ratio(vars, '--border-overlay', s));
    quiet.forEach((r, i) => {
      expect(r, `${name} --border-overlay on ${SURF[i]}`).toBeGreaterThanOrEqual(1.15);
      expect(r, `${name} --border-overlay on ${SURF[i]}`).toBeLessThanOrEqual(1.6);
    });
    expect(quiet.reduce((a, b) => a + b, 0) / quiet.length, `${name} --border-overlay average`).toBeLessThanOrEqual(1.5);
  }
});

// Owner design decision (2026-12-31): resting borders are quiet everywhere; controls, segments and
// cards use the ~1.25-1.5:1 --border-overlay hairline, never the 3:1 --line-ui. Non-text contrast
// (WCAG 1.4.11) is carried by the 2px :focus-visible outline (--focus, >= 3:1) and the hover state.
test('resting control/segment/card borders use the quiet overlay token, never the strong --line-ui', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const groups = src('styles/button-group.css');
  expect(groups).toContain('border: 1px solid var(--border-overlay)');
  expect(groups).toContain('border-inline-start: 1px solid var(--border-overlay)');
  expect(groups).toContain('.tabs-panel {\n  border: 1px solid var(--border-overlay);');
  expect(groups).not.toMatch(/border:\s*1px solid var\(--line-ui\)/);
  expect(groups).not.toContain('border: var(--border)');
  expect(src('ui/DrillButton.tsx')).toContain('border border-border');
  expect(src('ui/DrillButton.tsx')).not.toContain('border border-line');
  expect(src('ui/Button.tsx')).toContain("'border border-border bg-glass text-fg-1 hover:border-primary");
  expect(src('ui/Input.tsx')).toContain('border border-border hover:border-line focus:border-primary');
  expect(src('ui/MultiInput.tsx')).toContain('border-border hover:border-line focus:border-primary');
  expect(src('ui/MultiInput.tsx')).not.toContain('focus:outline-none');
  expect(src('ui/SelectionList.tsx')).toContain('border border-border');
  expect(src('ui/Switch.tsx')).toContain('border border-border hover:border-line');
  expect(src('ui/Checkbox.tsx')).toContain('border border-border hover:border-line');
  expect(src('ui/Slider.tsx')).toContain('border border-border');
  expect(src('ui/SegmentedControl.tsx')).toContain('border-border [&+&]:border-l');
  expect(src('ui/SegmentedControl.tsx')).not.toContain('border-line');
  expect(src('ui/TabStrip.tsx')).toContain('border-border border-t-2 border-t-primary');
  expect(src('ui/TabStrip.tsx')).not.toMatch(/'[^']*border-line[^']*'/);
  for (const [name, vars] of Object.entries({ dark, light })) {
    const quiet = SURF.map((s) => ratio(vars, '--border-overlay', s));
    quiet.forEach((r, i) => {
      expect(r, `${name} resting border --border-overlay on ${SURF[i]}`).toBeGreaterThanOrEqual(1.15);
      expect(r, `${name} resting border --border-overlay on ${SURF[i]}`).toBeLessThanOrEqual(1.6);
    });
    expect(quiet.reduce((a, b) => a + b, 0) / quiet.length, `${name} resting border average`).toBeLessThanOrEqual(1.5);
  }
});

test('focus and hover stay strong: 2px --focus outline and >= 3:1 accent edges', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const kit = src('styles/kit.css');
  expect(kit).toMatch(/:focus-visible \{\s*outline: 2px solid var\(--focus\);\s*outline-offset: 2px;/);
  expect(src('ui/Button.tsx')).toContain('hover:border-primary');
  expect(src('ui/DrillButton.tsx')).toContain('hover:border-primary');
  expect(src('ui/DrillButton.tsx')).toContain('focus-visible:ring-2 focus-visible:ring-ring');
  expect(src('ui/DrillButton.tsx')).not.toContain('focus-visible:ring-primary');
  expect(src('ui/Input.tsx')).toContain('focus:border-primary');
  expect(src('ui/TabStrip.tsx')).toContain('border-t-2 border-t-primary');
  for (const [name, vars] of Object.entries({ dark, light })) {
    for (const s of [...SURF, ...TINT]) expect(ratio(vars, '--focus', s), `${name} --focus on ${s}`).toBeGreaterThanOrEqual(3);
  }
});

test('validation red outranks hover/focus edges on an invalid field', () => {
  const kit = readFileSync(new URL('../src/styles/kit.css', import.meta.url), 'utf8');
  expect(kit).toMatch(/input\[aria-invalid="true"\]:hover[^{]*\{[^}]*border-color: var\(--red\)/);
  expect(kit).toMatch(/input\[aria-invalid="true"\]:focus[^{]*\{[^}]*border-color: var\(--red\)/);
  expect(readFileSync(new URL('../src/ui/Input.tsx', import.meta.url), 'utf8')).not.toMatch(/aria-invalid:border-/);
});

test('prefers-contrast tokens compute to the 7:1 text ramp on every surface', () => {
  const kit = readFileSync(new URL('../src/styles/kit.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const m = kit.match(/@media \(prefers-contrast: more\)\s*\{\s*:root:root\s*\{([^}]*)\}\s*\}/);
  expect(m).not.toBeNull();
  const hc = Object.fromEntries([...m![1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
  expect(hc['--line-ui']).toBe('var(--fg-2)');
  expect(hc['--border-color']).toBe('var(--line-ui)');
  expect(hc['--border-overlay']).toBe('var(--line-ui)');
  for (const [name, vars] of Object.entries({ dark: { ...dark, ...hc }, light: { ...light, ...hc } })) {
    for (const s of [...SURF, ...TINT]) {
      expect(ratio(vars, '--line-ui', s), `${name} hc --line-ui on ${s}`).toBeGreaterThanOrEqual(7);
      expect(ratio(vars, '--border-color', s), `${name} hc --border-color on ${s}`).toBeGreaterThanOrEqual(7);
      expect(ratio(vars, '--border-overlay', s), `${name} hc --border-overlay on ${s}`).toBeGreaterThanOrEqual(7);
    }
  }
});
test('every text-* utility the preset overrides is AAA on bg-0..bg-4 (both themes), and no raw fill colour can fall through as text', async () => {
  // @ts-expect-error plain JS preset, no declaration file
  const { default: preset } = (await import('../src/styles/tailwind.preset.js')) as { default: { theme: { extend: unknown } } };
  const ext = preset.theme.extend as { textColor: Record<string, string>; colors: Record<string, string> };
  for (const [key, v] of Object.entries(ext.textColor)) {
    const tok = v.match(/^var\((--[\w-]+)\)$/)![1]!;
    for (const [name, vars] of Object.entries({ dark, light })) for (const bg of SURF.slice(0, 5)) expect(ratio(vars, tok, bg), `${name} text-${key} (${tok}) on ${bg}`).toBeGreaterThanOrEqual(7);
  }
  // The swatch colours that read as text somewhere (sentiment / brand / OEV) must each be remapped to an fg-* token.
  for (const k of ['primary', 'secondary', 'oev', 'green', 'red', 'destructive']) expect(ext.textColor, `text-${k}`).toHaveProperty(k);
});
