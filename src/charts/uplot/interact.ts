/**
 * Gesture plugin: wheel zoom and horizontal pan, drag and pinch pan, double-click reset, y pan, and y-axis rescale.
 *
 * Y is never written by hand. Every value scale's range fn (`range()`) runs whenever x is written, over the
 * visible data, so gestures write x only. A y pin (a drag past 4px, or a y-axis rescale) holds one window that the
 * range fn returns until `rearm()`. Only gestures emit `onUserRange`; `writeX` (programmatic, mirrored and
 * double-click resets) never does.
 */
import type uPlot from 'uplot';

export interface Range {
  min: number;
  max: number;
}

export interface InteractOpts {
  /**
   * Drag pans y as well (price chart): a drag pins the value window once it has moved 4px. `'off'` disables every y pin,
   * the drag and the y-axis rescale (a % view, whose y range is relative). Default false: an x-only drag.
   */
  panY?: boolean | 'off';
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
  /** Runs when the last gesture or frame write has settled (no drag, pinch, axis drag or pending frame). */
  onGestureEnd?: (self: uPlot) => void;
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
  /** True while a drag, pinch or axis drag runs, or a gesture write waits for its frame. */
  active(): boolean;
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

/** `writeX` unless the plot already shows [min, max]: an identical window re-runs no range fn and repaths nothing. */
export function writeXIfChanged(u: uPlot, min: number, max: number): void {
  const s = u.scales.x;
  if (s.min === min && s.max === max) return;
  writeX(u, min, max);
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

/** A value-axis press: the window then, the press as px above the plot bottom, and the plot height. */
export interface AxisPress {
  lo: number;
  hi: number;
  log: boolean;
  from: number;
  h: number;
}

/**
 * The value window of a value-axis drag, TradingView's price-scale rule: the press-time window scaled around its
 * centre by (from + 0.2(h-1)) / (at + 0.2(h-1)), never under 0.1, where `at` is the pointer in px above the plot
 * bottom. Dragging up stretches the plot (the window narrows), down compresses it. A log scale scales in log space.
 */
export function axisScale(p: AxisPress, at: number): Range {
  const pad = Math.max(1, (p.h - 1) * 0.2);
  return scaleAround(p.lo, p.hi, p.log, Math.max(0.1, (p.from + pad) / (Math.max(0, at) + pad)));
}

/** [lo, hi] scaled by `k` around its centre (in log space on a log scale): k < 1 narrows, k > 1 widens. */
export function scaleAround(lo: number, hi: number, log: boolean, k: number): Range {
  const f = log ? Math.log : (v: number) => v;
  const g = log ? Math.exp : (v: number) => v;
  const c = (f(lo) + f(hi)) / 2;
  const half = ((f(hi) - f(lo)) / 2) * k;
  return { min: g(c - half), max: g(c + half) };
}

/** The value window of one wheel step over the value axis: wheel up (deltaY < 0) narrows, down widens, the plot wheel's rate. */
export function axisWheel(lo: number, hi: number, log: boolean, deltaY: number): Range | null {
  const r = scaleAround(lo, hi, log, Math.exp(deltaY * 0.0015));
  return Number.isFinite(r.min) && Number.isFinite(r.max) && r.max > r.min ? r : null;
}

export function interact(o: InteractOpts = {}): Interact {
  const yKey = o.yScale ?? 'y';
  const minSpan = o.minSpan ?? 60;
  let self: uPlot | null = null;
  let locked = false;
  let pinned: Range | null = null;
  let gate: ReturnType<typeof createRangeGate> | null = null;
  let pinch: { dist: number; mid: number; min: number; max: number } | null = null;
  let drag: { x: number; y: number; min: number; max: number; yMin: number; yMax: number; w: number; h: number; log: boolean; pinY: boolean; touch: boolean } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let axisDrag: AxisPress | null = null;
  /** The x write waiting for the next frame: its window, and whether its commit is the user's (emits). */
  let pend: { x: Range; emit: boolean } | null = null;
  /** The y pin moved since the last frame write, so that write runs even over an identical window. */
  let pinDirty = false;
  /** The one pending frame of this plot: every pointer or wheel step in a frame collapses into its flush. */
  let frame = 0;

  const busy = () => drag != null || pinch != null || axisDrag != null || frame !== 0;

  const xNow = (u: uPlot): Range | null => {
    const { min, max } = u.scales.x;
    return min != null && max != null ? { min, max } : null;
  };

  const cancelFrame = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pend = null;
    pinDirty = false;
  };

  /** The frame's one write: the target window (only if it moved or a pin did), then the user's emit, then the end check. */
  const flush = (u: uPlot) => {
    frame = 0;
    const p = pend;
    pend = null;
    if (!p) return;
    const s = u.scales.x;
    if (pinDirty || s.min !== p.x.min || s.max !== p.x.max) writeX(u, p.x.min, p.x.max);
    pinDirty = false;
    if (p.emit) gate?.user(p.x.min, p.x.max);
    if (!busy()) o.onGestureEnd?.(u);
  };

  /** Stores a gesture's x target and schedules the frame flush. `x` null: the window now (or pending). */
  const queue = (u: uPlot, x: Range | null, emit: boolean) => {
    const base = x ?? pend?.x ?? xNow(u);
    if (!base) return;
    pend = { x: base, emit: emit || (pend?.emit ?? false) };
    frame ||= requestAnimationFrame(() => flush(u));
  };

  const zoomAt = (u: uPlot, at: number, factor: number, base: Range) => {
    const span = (base.max - base.min) * factor;
    if (span < minSpan) return;
    const k = (at - base.min) / (base.max - base.min);
    queue(u, { min: at - span * k, max: at + span * (1 - k) }, true);
  };

  /**
   * The plot's box in client px: uPlot's own `rect`, measured on pointer enter and dropped on any scroll or resize, so
   * no pointer or wheel step forces a layout read.
   */
  const box = (u: uPlot): DOMRect => u.rect;

  const local = (u: uPlot, e: { clientX: number; clientY: number }) => {
    const r = box(u);
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onWheel = (e: WheelEvent) => {
    const u = self;
    if (!u || locked) return;
    e.preventDefault();
    // Steps queued this frame stack on the pending window, not the drawn one.
    const base = pend?.x ?? xNow(u);
    if (!base) return;
    // A horizontal wheel or trackpad swipe pans x; a vertical one zooms around the cursor.
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const dv = (e.deltaX / box(u).width) * (base.max - base.min);
      queue(u, { min: base.min + dv, max: base.max + dv }, true);
      return;
    }
    const at = base.min + (local(u, e).x / box(u).width) * (base.max - base.min);
    zoomAt(u, at, Math.exp(e.deltaY * 0.0015), base);
  };

  /** The value window a y drag shows: `frac` of the press-time window, shifted linearly, or shifted in log space (never reaching 0). */
  const shifted = (d: { yMin: number; yMax: number; log: boolean }, frac: number): Range => {
    if (!d.log) {
      const dy = frac * (d.yMax - d.yMin);
      return { min: d.yMin + dy, max: d.yMax + dy };
    }
    const k = Math.exp(frac * (Math.log(d.yMax) - Math.log(d.yMin)));
    return { min: d.yMin * k, max: d.yMax * k };
  };

  /**
   * Whether the pointer is on the value axis: beside the plot on the axis side, within the plot's height. Geometry,
   * not the `.u-axis` div: uPlot makes that div only for an axis whose size is non-zero at init, and a label-sized
   * gutter is 0 then, so the div is missing on most panes.
   */
  const onYAxis = (u: uPlot, e: { clientX: number; clientY: number }): boolean => {
    const ax = u.axes.find((a) => a.scale === yKey);
    if (!ax) return false;
    const r = box(u);
    if (e.clientY < r.top || e.clientY > r.bottom) return false;
    return ax.side === 3 ? e.clientX < r.left : e.clientX > r.right;
  };

  const onAxisDown = (e: PointerEvent) => {
    const u = self;
    if (!u || locked || o.panY === 'off' || e.button !== 0 || !onYAxis(u, e)) return;
    const yr = u.scales[yKey];
    if (yr?.min == null || yr.max == null) return;
    const r = box(u);
    axisDrag = { from: r.bottom - e.clientY, h: r.height, lo: yr.min, hi: yr.max, log: yr.distr === 3 && yr.min > 0 };
    u.root.setPointerCapture?.(e.pointerId);
  };

  /** A value-axis drag rescales the press-time window (`axisScale`); a hover there shows the resize cursor. */
  const onAxisMove = (e: PointerEvent) => {
    const u = self;
    if (!u || locked || o.panY === 'off') return;
    if (!axisDrag) {
      const c = onYAxis(u, e) ? 'ns-resize' : '';
      if (u.root.style.cursor !== c) u.root.style.cursor = c;
      return;
    }
    pinned = axisScale(axisDrag, box(u).bottom - e.clientY);
    pinDirty = true;
    queue(u, null, false);
  };

  /** A touch on the value axis is the axis drag's, not the page's: cancelling its touchstart keeps the page from scrolling. */
  const onAxisTouch = (e: TouchEvent) => {
    const u = self;
    const t = e.touches[0];
    if (u && t && e.touches.length === 1 && !locked && o.panY !== 'off' && onYAxis(u, t)) e.preventDefault();
  };

  /** A wheel over the value axis scales the value window (TradingView); over the plot it stays a time zoom (`onWheel`). */
  const onAxisWheel = (e: WheelEvent) => {
    const u = self;
    if (!u || locked || o.panY === 'off' || axisDrag || !onYAxis(u, e)) return;
    e.preventDefault();
    const yr = u.scales[yKey];
    const lo = pinned?.min ?? yr?.min;
    const hi = pinned?.max ?? yr?.max;
    if (lo == null || hi == null) return;
    const r = axisWheel(lo, hi, yr?.distr === 3 && lo > 0, e.deltaY);
    if (!r) return;
    pinned = r;
    pinDirty = true;
    queue(u, null, false);
  };

  const onAxisUp = () => {
    axisDrag = null;
    if (self && !busy()) o.onGestureEnd?.(self);
  };

  const onRootDouble = (e: MouseEvent) => {
    const u = self;
    if (!u || locked || !onYAxis(u, e)) return;
    pinned = null;
    rerange();
  };

  const onDown = (e: PointerEvent) => {
    const u = self;
    if (!u || locked) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    u.over.setPointerCapture?.(e.pointerId);
    const { min, max } = u.scales.x;
    const yr = u.scales[yKey];
    if (pointers.size === 1 && min != null && max != null) {
      const { width, height } = box(u);
      const yMin = yr?.min ?? 0;
      const yMax = yr?.max ?? 0;
      drag = { x: e.clientX, y: e.clientY, min, max, yMin, yMax, w: width, h: height, log: yr?.distr === 3 && yMin > 0, pinY: false, touch: e.pointerType === 'touch' };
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
    const dy = e.clientY - drag.y;
    // The y pin starts once a mouse/pen drag has moved 4px vertically, so a horizontal pan never moves y. Touch never
    // pins y (TVLC vertTouchDrag=false): vertical touch belongs to page scroll.
    if (o.panY === true && !drag.touch && (drag.pinY || Math.abs(dy) > 4)) {
      drag.pinY = true;
      pinned = shifted(drag, dy / drag.h);
      pinDirty = true;
    }
    queue(u, { min: drag.min - dv, max: drag.max - dv }, true);
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) drag = null;
    if (self && !busy()) o.onGestureEnd?.(self);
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
    pend = null;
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
          // Vertical touch always scrolls the page; a horizontal touch drag pans x (TVLC vertTouchDrag=false, B53).
          u.over.style.touchAction = 'pan-y';
          u.over.addEventListener('wheel', onWheel, { passive: false });
          u.over.addEventListener('pointerdown', onDown);
          u.over.addEventListener('pointermove', onMove);
          u.over.addEventListener('pointerup', onUp);
          u.over.addEventListener('pointercancel', onUp);
          u.over.addEventListener('dblclick', onDouble);
          // The axes sit in root, beside over: their drags and double-clicks are read here.
          u.root.addEventListener('pointerdown', onAxisDown);
          u.root.addEventListener('pointermove', onAxisMove);
          u.root.addEventListener('pointerup', onAxisUp);
          u.root.addEventListener('pointercancel', onAxisUp);
          u.root.addEventListener('dblclick', onRootDouble);
          u.root.addEventListener('wheel', onAxisWheel, { passive: false });
          u.root.addEventListener('touchstart', onAxisTouch, { passive: false });
        },
        destroy(u) {
          u.over.removeEventListener('wheel', onWheel);
          u.over.removeEventListener('pointerdown', onDown);
          u.over.removeEventListener('pointermove', onMove);
          u.over.removeEventListener('pointerup', onUp);
          u.over.removeEventListener('pointercancel', onUp);
          u.over.removeEventListener('dblclick', onDouble);
          u.root.removeEventListener('pointerdown', onAxisDown);
          u.root.removeEventListener('pointermove', onAxisMove);
          u.root.removeEventListener('pointerup', onAxisUp);
          u.root.removeEventListener('pointercancel', onAxisUp);
          u.root.removeEventListener('dblclick', onRootDouble);
          u.root.removeEventListener('wheel', onAxisWheel);
          u.root.removeEventListener('touchstart', onAxisTouch);
          xWriters.delete(u);
          cancelFrame();
          pointers.clear();
          axisDrag = null;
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
        axisDrag = null;
        cancelFrame();
      }
    },
    active: busy,
  };
}
