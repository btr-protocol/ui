/** Resolved (canvas-parseable) theme colours for uPlot, which takes no CSS variables.
 *  Read fresh from the live tokens on every call, so a theme switch is picked up at once. */
export interface ThemeColors {
  fg0: string;
  fg2: string;
  bg1: string;
  bg2: string;
  chartBorder: string;
  chartGrid: string;
  /** Crosshair lines: quieter than the axis text. */
  crosshair: string;
  chartText: string;
}

let ctx: CanvasRenderingContext2D | null = null;
const to = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
const hex = (r: number, g: number, b: number) => `#${to(r)}${to(g)}${to(b)}`;
type RGBA = [number, number, number, number];

/** Resolve var(--x) chains from a computed style (also covers happy-dom's raw custom-prop values). */
function resolveVars(v: string, s: CSSStyleDeclaration, depth = 0): string {
  if (depth > 12 || !v.includes('var(')) return v;
  return v.replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/g, (_, name: string, fallback?: string) => {
    const got = s.getPropertyValue(name).trim() || fallback || '';
    return resolveVars(got, s, depth + 1);
  });
}

const channel = (x: string) => (x.endsWith('%') ? parseFloat(x) * 2.55 : Number(x));
const alphaOf = (x: string | undefined) =>
  x == null ? 1 : x.endsWith('%') ? parseFloat(x) / 100 : Number(x);

/** Any CSS colour → RGBA (hex, rgb/rgba, color-mix, transparent, canvas fallback). */
function parseColorRGBA(value: string, depth = 0): RGBA | null {
  const v = value.trim();
  if (!v || depth > 8) return null;
  if (v === 'transparent') return [0, 0, 0, 0];
  if (v[0] === '#') {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join('') : v.slice(1);
    if (h.length !== 6 && h.length !== 8) return null;
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    ];
  }
  if (/^rgba?\(/i.test(v)) {
    const inner = v.slice(v.indexOf('(') + 1, -1).trim().replace(/\s*,\s*/g, ' ');
    const [rgbPart = '', aPart] = inner.split('/');
    const parts = rgbPart.trim().split(/\s+/);
    if (parts.length < 3) return null;
    return [
      channel(parts[0]!),
      channel(parts[1]!),
      channel(parts[2]!),
      alphaOf(aPart ?? parts[3]),
    ];
  }
  const mix = v.match(/^color-mix\(\s*in\s+srgb\s*,\s*(.+?)\s+([\d.]+)%\s*,\s*(.+)\s*\)$/i);
  if (mix) {
    const p = parseFloat(mix[2]!) / 100;
    const a = parseColorRGBA(mix[1]!, depth + 1);
    const b = parseColorRGBA(mix[3]!, depth + 1) ?? [0, 0, 0, 0];
    if (!a) return null;
    const alpha = a[3] * p + b[3] * (1 - p);
    if (alpha === 0) return [0, 0, 0, 0];
    return [
      (a[0] * a[3] * p + b[0] * b[3] * (1 - p)) / alpha,
      (a[1] * a[3] * p + b[1] * b[3] * (1 - p)) / alpha,
      (a[2] * a[3] * p + b[2] * b[3] * (1 - p)) / alpha,
      alpha,
    ];
  }
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = v;
  const n = String(ctx.fillStyle);
  if (n === v) {
    const srgb = n.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/i);
    if (srgb) return [parseFloat(srgb[1]!) * 255, parseFloat(srgb[2]!) * 255, parseFloat(srgb[3]!) * 255, srgb[4] ? parseFloat(srgb[4]) : 1];
    return null;
  }
  return parseColorRGBA(n, depth + 1);
}

const over = (fg: RGBA, bg: RGBA): RGBA => [
  fg[0] * fg[3] + bg[0] * (1 - fg[3]),
  fg[1] * fg[3] + bg[1] * (1 - fg[3]),
  fg[2] * fg[3] + bg[2] * (1 - fg[3]),
  1,
];
const hexOf = (c: RGBA) => hex(c[0], c[1], c[2]);

const token = (s: CSSStyleDeclaration, name: string): RGBA =>
  parseColorRGBA(resolveVars(s.getPropertyValue(name).trim(), s)) ?? [0, 0, 0, 1];

export function chartColors(): ThemeColors {
  const s = getComputedStyle(document.documentElement);
  const bg0 = over(token(s, '--bg-0'), [255, 255, 255, 1]);
  const bg1 = over(token(s, '--bg-1'), bg0);
  const bg2 = over(token(s, '--bg-2'), bg0);
  // Alpha-bearing tokens composite over the resolved bg-1 surface (no dropped alpha in canvas).
  const on = (name: string) => hexOf(over(token(s, name), bg1));
  return {
    fg0: on('--fg-0'),
    fg2: on('--fg-2'),
    bg1: hexOf(bg1),
    bg2: hexOf(bg2),
    chartBorder: on('--border-color'),
    chartGrid: on('--chart-grid'),
    crosshair: on('--chart-crosshair'),
    // Text tokens may be non-colour shorthand; the front passes the raw value.
    chartText: resolveVars(s.getPropertyValue('--chart-text').trim(), s),
  };
}

/** One theme token (e.g. `--orange`) as #rrggbb composited over bg-1 when it carries alpha. */
export const themeColor = (name: string): string => {
  const s = getComputedStyle(document.documentElement);
  const bg0 = over(token(s, '--bg-0'), [255, 255, 255, 1]);
  const bg1 = over(token(s, '--bg-1'), bg0);
  return hexOf(over(token(s, name), bg1));
};

export const SERIES_COUNT = 16;
/** CSS variable of the n-th series colour (cycles after 6). Pair with `themeColor` for the canvas. */
export const seriesVar = (i: number): string => `--series-${(((i % SERIES_COUNT) + SERIES_COUNT) % SERIES_COUNT) + 1}`;
/** The first `n` series colours as #rrggbb for the live theme (re-read after a theme switch). */
export const seriesColors = (n: number): string[] => Array.from({ length: n }, (_, i) => themeColor(seriesVar(i)));

const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
function toHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d === 0) return [0, 0, l];
  const sat = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, sat, l];
}
function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
/** Hue order for `distinctShade`: 12 hues 30 deg apart, neighbours in the list as far apart as possible. */
const HUE_ORDER = [0, 6, 3, 9, 1, 7, 4, 10, 2, 8, 5, 11];
export const DISTINCT_MAX = HUE_ORDER.length;
/** The i-th of at most DISTINCT_MAX clearly distinct series colours (#rrggbb): 12 hues 30 deg apart starting at the brand orange, same
 *  saturation, theme-tuned lightness, yellows/greens darker on light (the bright yellow is unreadable on white). Past 12 a chart should fold
 *  its tail into one "Other" series, never reuse a hue. */
export function distinctShade(i: number, theme: 'light' | 'dark'): string {
  const k = ((i % DISTINCT_MAX) + DISTINCT_MAX) % DISTINCT_MAX;
  const h = (25 + 30 * HUE_ORDER[k]) % 360;
  const bright = h >= 45 && h <= 165; // yellow -> green: high luminance at equal lightness
  // the second six sit 30 deg from one of the first six: they also differ in lightness (deeper on dark, paler on light), never a near-twin
  const second = k >= DISTINCT_MAX / 2;
  const l = theme === 'light' ? (bright ? 0.36 : 0.47) + (second ? 0.16 : 0) : (bright ? 0.55 : 0.63) - (second ? 0.2 : 0);
  return fromHsl(h, second ? 0.6 : 0.72, l);
}

/** The n-th DISTINCT series colour as #rrggbb: the palette for the first SERIES_COUNT, then, lap by lap, the same palette with the HUE rotated (+28 deg per
 *  lap, so orange does not come back as a lighter orange) and the lightness alternated, so a view with many series (every asset of a Safe) never repeats
 *  a colour among the visible ones. Re-read after a theme switch. */
export function seriesShade(i: number): string {
  const base = themeColor(seriesVar(i));
  const lap = Math.floor(Math.max(0, i) / SERIES_COUNT);
  if (lap === 0) return base;
  const [h, s, l] = toHsl(rgb(base));
  const dl = (lap % 2 === 1 ? 0.12 : -0.1) * Math.ceil(lap / 2);
  return fromHsl((h + 28 * lap) % 360, Math.min(1, s), Math.min(0.85, Math.max(0.25, l + dl)));
}

/** FNV-1a slot of a key in the 16-slot series palette: stable across runs, engines and themes. */
export function seriesSlot(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h >>> 0) % SERIES_COUNT;
}

/** Colours (#rrggbb, live theme) for the keys of ONE chart, aligned to `keys`: a key keeps its hashed slot on every chart and reload; it moves to the
 *  next free slot only when two keys of THIS chart collide. Placement is in sorted order, so it never depends on the order passed in. */
export function keyColors(keys: readonly string[]): string[] {
  const used = new Set<number>();
  const slot = new Map<string, number>();
  for (const key of [...new Set(keys)].sort()) {
    let s = seriesSlot(key);
    if (used.size < SERIES_COUNT) while (used.has(s)) s = (s + 1) % SERIES_COUNT;
    used.add(s);
    slot.set(key, s);
  }
  const col = new Map([...slot].map(([k, s]) => [k, themeColor(seriesVar(s))]));
  return keys.map((k) => col.get(k)!);
}

/** Fixed series slot (0-based) per major asset, so an asset wears ONE colour on every chart, table and legend of the app: the stables on the
 *  blue/green/teal side, the gas asset on the violet, BTC on the brand orange. Any other symbol hashes into a slot no major asset owns. */
const ASSET_SLOT: Record<string, number> = {
  USDC: 1, USDCB: 14, USDT: 2, USDT0: 2, USDS: 10, EURC: 12, EURCB: 12, JPYC: 3, QCAD: 7,
  MON: 5, WMON: 5, ETH: 9, WETH: 9, BTC: 0, WBTC: 0, CBBTC: 15, XAUT: 8, XAUT0: 8, BNB: 4, NVDA: 13,
};
/** Slots no major asset owns: an unknown symbol hashes into these, never onto USDC's or MON's colour. */
const FREE_SLOTS = Array.from({ length: SERIES_COUNT }, (_, i) => i).filter(
  (i) => !Object.values(ASSET_SLOT).includes(i),
);
export const assetSlot = (symbol: string): number => {
  const s = symbol.trim().toUpperCase();
  return ASSET_SLOT[s] ?? FREE_SLOTS[seriesSlot(s) % FREE_SLOTS.length]!;
};
/** THE colour of an asset (#rrggbb, live theme): same symbol, same colour, everywhere. */
export const assetColor = (symbol: string): string => themeColor(seriesVar(assetSlot(symbol)));
