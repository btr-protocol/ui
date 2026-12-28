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

/** Any CSS colour to #rrggbb; #000000 on failure. */
function parseColor(value: string): string {
  const v = value.trim();
  if (!v) return '#000000';
  if (v[0] === '#') return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase() : v.toLowerCase();
  // Canvas does not support color-mix(): mix manually.
  const m = v.match(/color-mix\(in\s+srgb,\s*([^,]+?)\s+(\d+(?:\.\d+)?)%,\s*([^)]+)\)/i);
  if (m) {
    const p = parseFloat(m[2]) / 100;
    const a = parseColor(m[1]);
    const b = parseColor(m[3]);
    const c = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
    return hex(c(a, 1) * p + c(b, 1) * (1 - p), c(a, 3) * p + c(b, 3) * (1 - p), c(a, 5) * p + c(b, 5) * (1 - p));
  }
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return '#000000';
  ctx.fillStyle = v;
  const n = String(ctx.fillStyle);
  if (n[0] === '#') return n.toLowerCase();
  const rgb = n.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) return hex(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
  const srgb = n.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if (srgb) return hex(parseFloat(srgb[1]) * 255, parseFloat(srgb[2]) * 255, parseFloat(srgb[3]) * 255);
  return '#000000';
}

export function chartColors(): ThemeColors {
  const s = getComputedStyle(document.documentElement);
  const get = (name: string) => parseColor(s.getPropertyValue(name));
  return {
    fg0: get('--fg-0'),
    fg2: get('--fg-2'),
    bg1: get('--bg-1'),
    bg2: get('--bg-2'),
    chartBorder: get('--border-color'),
    chartGrid: get('--chart-grid'),
    crosshair: get('--chart-crosshair'),
    // Text tokens may be non-colour shorthand; the front passes the raw value.
    chartText: s.getPropertyValue('--chart-text').trim(),
  };
}

/** One theme token (e.g. `--orange`) as #rrggbb. */
export const themeColor = (name: string): string => parseColor(getComputedStyle(document.documentElement).getPropertyValue(name));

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
