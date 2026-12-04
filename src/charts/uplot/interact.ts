/**
 * Gesture plugin: wheel zoom, drag and pinch pan, double-click reset, optional y pan.
 *
 * Y is never written by hand. Every value scale's range fn (`range()`) runs whenever x is written, over the
 * visible data, so gestures write x only. A y pan pins one window (`pin`) that the range fn returns until
 * `rearm()`. Only gestures emit `onUserRange`; `writeX` (programmatic, mirrored and double-click resets) never does.
 */
import type uPlot from 'uplot';

export interface Range {
  min: number;
  max: number;
}

export interface InteractOpts {
  /** Pan y as well (price chart): a drag pins the value window. Default false. */
  panY?: boolean;
  /** Key of the value scale a y pan pins. Default 'y'. */
  yScale?: string;
  /** Called with the new x window after each gesture step, never for programmatic or mirrored writes. */
  onUserRange?: (self: uPlot, min: number, max: number) => void;
  /** Runs inside the batch before every x write (gesture, programmatic or mirrored): a % view rebases its data here, so the y range fns see the new values. */
  onX?: (self: uPlot, min: number, max: number) => void;
  /** Window a double-click resets to. Default: the full x extent of the data. */
  fit?: (self: uPlot) => Range | null;
  /** Called after a double-click reset wrote `r`. A reset is not the user's range: it never emits, so this hook owns any follow-up (a view cleared, peers reset quietly). */
  onReset?: (self: uPlot, r: Range) => void;
  /** Narrowest x window a gesture may reach, seconds. Default 60. */
  minSpan?: number;
}

export interface Interact {
  /** Add to the plot's `plugins`. */
  readonly plugin: uPlot.Plugin;
  /**
   * A scale's range fn: `rule` over the visible data extent [lo, hi] of that scale, or the pinned window for
   * the y scale while a pin holds. No visible value keeps the scale's current window.
   */
  range(rule: (lo: number, hi: number, key: string) => Range): uPlot.Range.Function;
  /** Hold the value window `y` until `rearm()`, and re-run the range fns now. */
  pin(y: Range): void;
  /** Drop the pin and re-run every range fn over the current x window. */
  rearm(): void;
  /** Disable pan and zoom (drawing mode) or restore them. */
  lock(on: boolean): void;
}

/** The x-write path of each live plot: `interact` registers it at init, so `writeX` runs the plot's own rebase. */
const xWriters = new WeakMap<uPlot, (min: number, max: number) => void>();

/**
 * Writes the x window of a kit plot. Emits nothing: the caller decides whether the write is the user's. The
 * write is one batch (rebase, then x), so the range fns see the new data in the same commit.
 */
export function writeX(u: uPlot, min: number, max: number): void {
  const w = xWriters.get(u);
  if (w) w(min, max);
  else u.setScale('x', { min, max });
}

/**
 * The x window a data swap keeps: `fit` when given, else the current window, else the extent of the data
 * (null with fewer than two points). A plain data push passes no `fit`, so the user's zoom survives it.
 */
export function keepX(cur: { min: number | null; max: number | null }, xs: ArrayLike<number>, fit?: Range | null): Range | null {
  if (fit) return fit;
  if (cur.min != null && cur.max != null) return { min: cur.min, max: cur.max };
  return xs.length > 1 ? { min: xs[0]!, max: xs[xs.length - 1]! } : null;
}

/**
 * The emit gate in front of `onUserRange`: passes a gesture range, and drops a range identical to the last
 * one emitted (a pinned edge re-reports the same window).
 */
export function createRangeGate(emit: (min: number, max: number) => void) {
  let last = '';
  return {
    user(min: number, max: number): void {
      const key = `${min}|${max}`;
      if (key === last) return;
      last = key;
      emit(min, max);
    },
  };
}

export function interact(o: InteractOpts = {}): Interact {
  const yKey = o.yScale ?? 'y';
  const minSpan = o.minSpan ?? 60;
  let self: uPlot | null = null;
  let locked = false;
  let pinned: Range | null = null;
  let gate: ReturnType<typeof createRangeGate> | null = null;
  let pinch: { dist: number; mid: number; min: number; max: number } | null = null;
  let drag: { x: number; y: number; min: number; max: number; yMin: number; yMax: number; w: number; h: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();

  /** One x write as a gesture: the write, then the emit. A y pan sets `pinned` before this call. */
  const gestureX = (u: uPlot, x: Range) => {
    writeX(u, x.min, x.max);
    gate?.user(x.min, x.max);
  };

  const zoomAt = (u: uPlot, at: number, factor: number, base: Range) => {
    const span = (base.max - base.min) * factor;
    if (span < minSpan) return;
    const k = (at - base.min) / (base.max - base.min);
    gestureX(u, { min: at - span * k, max: at + span * (1 - k) });
  };

  const local = (u: uPlot, e: { clientX: number; clientY: number }) => {
    const r = u.over.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onWheel = (e: WheelEvent) => {
    const u = self;
    if (!u || locked) return;
    e.preventDefault();
    const { min, max } = u.scales.x;
    if (min == null || max == null) return;
    const at = u.posToVal(local(u, e).x, 'x');
    zoomAt(u, at, Math.exp(e.deltaY * 0.0015), { min, max });
  };

  const onDown = (e: PointerEvent) => {
    const u = self;
    if (!u || locked) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    u.over.setPointerCapture?.(e.pointerId);
    const { min, max } = u.scales.x;
    const yr = u.scales[yKey];
    if (pointers.size === 1 && min != null && max != null) {
      const { width, height } = u.over.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, min, max, yMin: yr?.min ?? 0, yMax: yr?.max ?? 0, w: width, h: height };
    } else if (pointers.size === 2 && min != null && max != null) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const p = local(u, { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: u.posToVal(p.x, 'x'), min, max };
      drag = null;
    }
  };

  const onMove = (e: PointerEvent) => {
    const u = self;
    const p = pointers.get(e.pointerId);
    if (!u || !p || locked) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist > 0) zoomAt(u, pinch.mid, pinch.dist / dist, pinch);
      return;
    }
    if (!drag) return;
    const dv = ((e.clientX - drag.x) / drag.w) * (drag.max - drag.min);
    if (o.panY) {
      const dy = ((e.clientY - drag.y) / drag.h) * (drag.yMax - drag.yMin);
      pinned = { min: drag.yMin + dy, max: drag.yMax + dy };
    }
    gestureX(u, { min: drag.min - dv, max: drag.max - dv });
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) drag = null;
  };

  const fullExtent = (u: uPlot): Range | null => {
    const xs = u.data[0] as ArrayLike<number> | undefined;
    if (!xs || xs.length === 0) return null;
    return { min: xs[0]!, max: xs[xs.length - 1]! };
  };

  const onDouble = () => {
    const u = self;
    if (!u || locked) return;
    const r = o.fit ? o.fit(u) : fullExtent(u);
    if (!r) return;
    pinned = null;
    writeX(u, r.min, r.max);
    o.onReset?.(u, r);
  };

  const rerange = () => {
    const u = self;
    if (!u) return;
    const { min, max } = u.scales.x;
    if (min != null && max != null) writeX(u, min, max);
  };

  return {
    plugin: {
      hooks: {
        init(u) {
          xWriters.set(u, (min, max) =>
            u.batch(() => {
              o.onX?.(u, min, max);
              u.setScale('x', { min, max });
            }),
          );
        },
        ready(u) {
          self = u;
          gate = createRangeGate((min, max) => o.onUserRange?.(u, min, max));
          // Vertical touch stays with the page unless the chart pans y itself.
          u.over.style.touchAction = o.panY ? 'none' : 'pan-y';
          u.over.addEventListener('wheel', onWheel, { passive: false });
          u.over.addEventListener('pointerdown', onDown);
          u.over.addEventListener('pointermove', onMove);
          u.over.addEventListener('pointerup', onUp);
          u.over.addEventListener('pointercancel', onUp);
          u.over.addEventListener('dblclick', onDouble);
        },
        destroy(u) {
          u.over.removeEventListener('wheel', onWheel);
          u.over.removeEventListener('pointerdown', onDown);
          u.over.removeEventListener('pointermove', onMove);
          u.over.removeEventListener('pointerup', onUp);
          u.over.removeEventListener('pointercancel', onUp);
          u.over.removeEventListener('dblclick', onDouble);
          xWriters.delete(u);
          pointers.clear();
          self = null;
          gate = null;
        },
      },
    },
    range(rule) {
      return (u, lo, hi, key) => {
        if (key === yKey && pinned) return [pinned.min, pinned.max];
        if (lo == null || hi == null) {
          const cur = u.scales[key];
          return [cur?.min ?? 0, cur?.max ?? 1];
        }
        const r = rule(lo, hi, key);
        return [r.min, r.max];
      };
    },
    pin(y) {
      pinned = y;
      rerange();
    },
    rearm() {
      pinned = null;
      rerange();
    },
    lock(on) {
      locked = on;
      if (on) {
        pointers.clear();
        drag = null;
        pinch = null;
      }
    },
  };
}
