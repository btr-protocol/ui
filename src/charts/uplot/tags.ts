/**
 * Canvas overlay plugin: crosshair lines and axis chips, last-value tags with a short tick, and generic
 * price lines. Drawn on `hooks.draw` in device pixels; positions come from uPlot's own scales.
 */
import type uPlot from 'uplot';
import { uplotLib } from './lib';
import { timeLabel } from '../../lib/chart';
import { axisChips, CHIP, colors, DASH, font } from './theme';

export type LineStyle = 'solid' | 'dashed' | 'dotted';

/** A horizontal price line on the value scale. */
export interface PriceLine {
  value: number;
  color: string;
  /** CSS px. Default 1. */
  width?: number;
  /** Default 'solid'. */
  style?: LineStyle;
  /** Chip on the value axis: `true` shows the formatted value, a string shows that text. */
  axisTag?: string | boolean;
  /** Text drawn just above the line. */
  caption?: string;
  /** Side of the plot the caption hugs. Default 'left'. */
  captionSide?: 'left' | 'right';
}

export interface TagsOpts {
  /** Formats the value chips and the last-value tags. */
  fmt: (v: number) => string;
  /** Series whose last value gets a chip on the value axis and a tick at its level (never stacked or hidden series). */
  last?: { idx: number; color: string }[];
  /** Price lines, read at each draw: change them and call `Plot.redraw()` or `u.redraw(false, false)`. */
  lines?: () => readonly PriceLine[];
  /** Dashed vertical crosshair line. Default true. */
  crosshair?: boolean;
  /** Dashed horizontal crosshair rule. Default true. A synced plot the pointer is not on never draws it. */
  hLine?: boolean;
  /** Value chip on the value axis at the crosshair. Default true. Only the plot the pointer is on draws it (a synced peer never does). Replaced by `bucket` when that is set. */
  valueChip?: boolean;
  /**
   * Chips on the value axis for the crosshair's bucket (index `idx` of the x data): one per entry, in its colour, nudged
   * apart so no two overlap. Replaces the cursor's value chip. A synced peer draws its own entries.
   */
  bucket?: (self: uPlot, idx: number) => { value: number; text: string; color: string }[];
  /** Time chip on the time axis at the crosshair. Default true. */
  timeChip?: boolean;
  /** Value scale key. Default 'y'. */
  scale?: string;
}

const LINE_DASH: Record<LineStyle, number[]> = { solid: [], dashed: DASH, dotted: [1, 3] };

/**
 * Vertical positions of `ys` (any order) pushed apart so each chip of height `h` clears the one above it, kept inside
 * [lo, hi]. Same order out as in.
 */
export function nudge(ys: readonly number[], h: number, lo: number, hi: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]!);
  const out = new Array<number>(ys.length);
  let prev = -Infinity;
  for (const k of order) {
    out[k] = Math.max(ys[k]!, prev + h);
    prev = out[k]!;
  }
  let ceil = hi;
  for (const k of [...order].reverse()) {
    out[k] = Math.max(lo, Math.min(out[k]!, ceil));
    ceil = out[k]! - h;
  }
  return out;
}

/** Most last-value chips a plot `height` px tall can stack without touching: one chip per CHIP.h (at least 1). */
export function lastTagCapacity(height: number, chipH: number): number {
  return Math.max(1, Math.floor(height / chipH));
}

/** Reading epsilon for tag dedupe: equal within float noise AND the same formatted text collapse. */
const TAG_EPS = 1e-12;
const sameReading = (a: number, b: number) => Math.abs(a - b) <= TAG_EPS * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Last-value chips to draw for `items`, in paint order.
 * - Dedupe: collapse only series whose values are equal within the display epsilon AND whose
 *   formatted text is the same (13 legs flat at 0 draw ONE 0% chip; two distinct values that merely
 *   format alike both stay).
 * - Zero drop: when more than two series share the plot and EVERY actual value is 0, drop all tags
 *   (the baseline needs no text). Two all-zero series collapse to one chip like any duplicate.
 * - Capacity (plot height / chip height): `<= 0` draws none. Otherwise keep the highest and lowest
 *   readings and the last series first (dropping an actual-zero chip when room is short), then fill
 *   in paint order so `nudge` can never overlap chips to fit.
 */
export function foldLastTags<T extends { value: number; text: string }>(
  items: readonly T[],
  capacity = Infinity,
): T[] {
  if (items.length === 0 || capacity <= 0) return [];
  const unique: T[] = [];
  for (const it of items) {
    if (unique.some((seen) => seen.text === it.text && sameReading(seen.value, it.value))) continue;
    unique.push(it);
  }
  if (items.length > 2 && items.every((it) => it.value === 0)) return [];
  if (unique.length <= capacity) return unique;
  const nonZero = unique.filter((it) => it.value !== 0);
  const pool = nonZero.length >= capacity ? nonZero : unique;
  let max: T | undefined;
  let min: T | undefined;
  for (const it of pool) {
    if (!max || it.value > max.value) max = it;
    if (!min || it.value < min.value) min = it;
  }
  const keep = new Set<T>();
  if (max) keep.add(max);
  if (keep.size < capacity && min) keep.add(min);
  const last = pool[pool.length - 1];
  if (last && keep.size < capacity) keep.add(last);
  for (const it of pool) {
    if (keep.size >= capacity) break;
    keep.add(it);
  }
  return unique.filter((it) => keep.has(it));
}

/** Index of the entry of ascending `xs` nearest to `v` (ties go to the earlier one). */
export function nearestIndex(xs: ArrayLike<number>, v: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  if (hi < 0) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && v - xs[lo - 1]! <= xs[lo]! - v ? lo - 1 : lo;
}

/** Rendered width of chip and caption text per font: the same few strings are measured on every crosshair move. */
const widths = new Map<string, number>();
const WIDTH_CAP = 512;
function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  const key = `${ctx.font}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    w = ctx.measureText(text).width;
    if (widths.size >= WIDTH_CAP) widths.clear();
    widths.set(key, w);
  }
  return w;
}

/** The last non-null value of a series, or null. */
function lastValue(ys: ArrayLike<number | null>): number | null {
  for (let i = ys.length - 1; i >= 0; i--) if (ys[i] != null) return ys[i]!;
  return null;
}

/** Plots the pointer is over (the ones that own the crosshair's horizontal rule and value chip). */
const hovered = new WeakSet<uPlot>();

/**
 * Whether the pointer is over `u`'s plot area: a pointerenter/pointerleave flag kept by the `tags` plugin, so a cursor
 * hook asks a WeakSet, never the DOM (`:hover` matching per move). False for a plot without the plugin.
 */
export const isHovered = (u: uPlot): boolean => hovered.has(u);

export function tags(o: TagsOpts): uPlot.Plugin {
  const scale = o.scale ?? 'y';
  const crosshair = o.crosshair ?? true;
  const hLine = o.hLine ?? true;
  const timeChip = o.timeChip ?? true;
  const valueChip = o.valueChip ?? true;

  /** An opaque chip: neutral fill, `ink` text. A `stripe` colour (a series) is a 3px bar on its left edge, so the
   *  colour carries identity (>= 3:1 as a graphic) and never the text (>= 7:1 on the neutral fill). */
  const chip = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, ink: string, pr: number, align: 'left' | 'center', stripe?: string) => {
    const pad = CHIP.pad * pr;
    const bar = stripe ? CHIP.stripe * pr : 0;
    const w = textWidth(ctx, text) + pad * 2 + bar;
    const h = CHIP.h * pr;
    const x0 = align === 'center' ? x - w / 2 : x;
    ctx.fillStyle = fill;
    ctx.fillRect(x0, y - h / 2, w, h);
    if (stripe) {
      ctx.fillStyle = stripe;
      ctx.fillRect(x0, y - h / 2, bar, h);
    }
    ctx.fillStyle = ink;
    ctx.fillText(text, x0 + bar + pad, y);
  };

  const seg = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width: number, style: LineStyle, pr: number) => {
    ctx.beginPath();
    ctx.setLineDash(LINE_DASH[style].map((d) => d * pr));
    ctx.strokeStyle = color;
    ctx.lineWidth = width * pr;
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  const rule = (ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string, width: number, style: LineStyle, pr: number) =>
    seg(ctx, x0, y, x1, y, color, width, style, pr);
  /** Chip centres (device px) of `items`, pushed apart so no two overlap. */
  const stackY = (u: uPlot, items: { value: number }[], pr: number) =>
    nudge(items.map((it) => u.valToPos(it.value, scale, true)), CHIP.h * pr, u.bbox.top, u.bbox.top + u.bbox.height);
  /** Value-axis chips for `items`. */
  const chipStack = (u: uPlot, items: { value: number; text: string; color: string }[], c: ReturnType<typeof colors>, pr: number) => {
    const ys = stackY(u, items, pr);
    const x = u.bbox.left + u.bbox.width + CHIP.gap * pr;
    items.forEach((it, k) => chip(u.ctx, it.text, x, ys[k]!, c.bg1, c.fg0, pr, 'left', it.color));
  };

  /** The `last` series with a value inside the plot, and its level (device px), folded to the chips the gutter can hold. */
  const lastItems = (u: uPlot, pr: number) => {
    const { top, height } = u.bbox;
    const out: { value: number; text: string; color: string; y: number }[] = [];
    for (const s of o.last ?? []) {
      // A series the reader hid has no reading to tag.
      if (u.series[s.idx]?.show === false) continue;
      const v = lastValue((u.data[s.idx] ?? []) as ArrayLike<number | null>);
      if (v == null) continue;
      const y = u.valToPos(v, scale, true);
      if (Number.isFinite(y) && y >= top && y <= top + height) out.push({ value: v, text: o.fmt(v), color: s.color, y });
    }
    return foldLastTags(out, lastTagCapacity(height, CHIP.h * pr));
  };

  const drawTags = (u: uPlot) => {
    const { ctx } = u;
    const pr = uplotLib()?.pxRatio ?? 1;
    const { left, top, width, height } = u.bbox;
    const right = left + width;
    const bottom = top + height;
    const c = colors();
    ctx.save();
    ctx.font = font(10 * pr);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    for (const l of o.lines?.() ?? []) {
      const y = u.valToPos(l.value, scale, true);
      if (!Number.isFinite(y) || y < top || y > bottom) continue;
      rule(ctx, left, right, y, l.color, l.width ?? 1, l.style ?? 'solid', pr);
      if (l.caption) {
        const w = textWidth(ctx, l.caption);
        const x = l.captionSide === 'right' ? right - w - 4 * pr : left + 4 * pr;
        ctx.fillStyle = c.chartText; // neutral: series colours fail 7:1 as text; the rule above carries the colour
        ctx.fillText(l.caption, x, y - 8 * pr);
      }
      const tag = l.axisTag === true ? o.fmt(l.value) : l.axisTag || null;
      if (tag) chip(ctx, tag, right + CHIP.gap * pr, y, c.bg1, c.fg0, pr, 'left', l.color);
    }

    const last = lastItems(u, pr);
    for (const it of last) rule(ctx, right - 8 * pr, right, it.y, it.color, 2, 'solid', pr);
    chipStack(u, last, c, pr);
    ctx.restore();
  };

  // uPlot does not repaint on a cursor move, so the crosshair lives on its own canvas over the plot,
  // cleared and redrawn from setCursor (and from draw, so a repaint keeps it current).
  let overlay: HTMLCanvasElement | null = null;
  let octx: CanvasRenderingContext2D | null = null;
  const drawCrosshair = (u: uPlot) => {
    if (!crosshair && !hLine && !valueChip && !timeChip && !o.bucket) return;
    const src = u.ctx.canvas;
    if (!overlay) {
      overlay = document.createElement('canvas');
      overlay.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
      src.parentNode?.appendChild(overlay);
      octx = overlay.getContext('2d');
    }
    if (!octx) return;
    if (overlay.width !== src.width || overlay.height !== src.height) {
      overlay.width = src.width;
      overlay.height = src.height;
    }
    const ctx = octx;
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (u.cursor.left == null || u.cursor.left < 0 || u.cursor.top == null || u.cursor.top < 0) return;
    const pr = uplotLib()?.pxRatio ?? 1;
    const { left, top, width, height } = u.bbox;
    const right = left + width;
    const bottom = top + height;
    const c = colors();
    ctx.save();
    ctx.font = font(10 * pr);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const xs = (u.data[0] ?? []) as ArrayLike<number>;
    const i = nearestIndex(xs, u.posToVal(u.cursor.left, 'x'));
    if (i >= 0) {
      const x = u.valToPos(xs[i]!, 'x', true);
      if (crosshair) seg(ctx, x, top, x, bottom, c.crosshair, 1, 'dashed', pr);
      if (timeChip) chip(ctx, timeLabel(xs[i]!), x, bottom + 12 * pr, c.bg2, c.chartText, pr, 'center');
    }
    // A synced peer's cursor.top is a proportional position from another plot (uPlot.esm.js:5762-5765), not a value
    // here: only the plot the pointer is over draws the rule and the value chip. cursor.event is not used: setCursor
    // (a table-row highlight) never clears a stale one (uPlot.esm.js:3583).
    const own = u.cursor.sync?.key == null || hovered.has(u);
    const y = top + u.cursor.top * pr;
    if (own && hLine) rule(ctx, left, right, y, c.crosshair, 1, 'dashed', pr);
    if (o.bucket) {
      if (i >= 0) chipStack(u, o.bucket(u, i), c, pr);
    } else if (own && valueChip) chip(ctx, o.fmt(u.posToVal(u.cursor.top, scale)), right + CHIP.gap * pr, y, c.bg2, c.chartText, pr, 'left');
    ctx.restore();
  };

  return {
    hooks: {
      init: (u: uPlot) => {
        axisChips.set(u, () => {
          const pr = uplotLib()?.pxRatio ?? 1;
          const items = lastItems(u, pr);
          const ys = stackY(u, items, pr);
          return items.map((it, k) => ({ text: it.text, y: (ys[k]! - u.bbox.top) / pr }));
        });
        u.over.addEventListener('pointerenter', () => hovered.add(u));
        u.over.addEventListener('pointerleave', () => hovered.delete(u));
      },
      draw: (u: uPlot) => {
        drawTags(u);
        drawCrosshair(u);
      },
      setCursor: drawCrosshair,
      // New values or a toggled series move the chips without moving a scale: re-lay the axis.
      setData: (u: uPlot) => u.redraw(false, true),
      setSeries: (u: uPlot, _idx: number | null, opts: uPlot.Series) => {
        if (opts.show != null) u.redraw(false, true);
      },
    },
  };
}
