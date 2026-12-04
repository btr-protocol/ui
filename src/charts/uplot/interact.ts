/**
 * Gesture plugin: wheel zoom, drag and pinch pan, double-click reset, optional y pan, and y autoscale re-arm.
 *
 * Only these handlers emit a user range (`onUserRange`). Programmatic `setScale`, resize, data pushes and
 * peer mirroring never do, so a range change cannot loop back through the sync group.
 */
import type uPlot from 'uplot';

export interface Range {
  min: number;
  max: number;
}

export interface InteractOpts {
  /** Pan and scale y as well (price chart). Default false: x only. */
  panY?: boolean;
  /** Y key of the scale the plugin autoscales and pans. Default 'y'. */
  yScale?: string;
  /** Called with the new x window after each user gesture step, never for programmatic changes. */
  onUserRange?: (self: uPlot, min: number, max: number) => void;
  /** Window a double-click resets to. Default: the full x extent of the data. */
  fit?: (self: uPlot) => Range | null;
  /** Maps the visible y extent to the y window (the price engine's autoscale). Default: TVLC margins (12% top, 8% bottom). */
  yRange?: (self: uPlot, lo: number, hi: number) => Range;
  /** Narrowest x window a gesture may reach, seconds. Default 60. */
  minSpan?: number;
}

export interface Interact {
  /** Add to the plot's `plugins`. */
  readonly plugin: uPlot.Plugin;
  /** Disable pan and zoom (drawing mode) or restore them. */
  lock(on: boolean): void;
  /** Re-arm y autoscale on the visible window (after a window or dataset change). */
  rearm(): void;
}

let muted = 0;
/** Runs `fn` with user-range emission muted. Programmatic and mirrored writes go through this. */
export function quiet<T>(fn: () => T): T {
  muted++;
  try {
    return fn();
  } finally {
    muted--;
  }
}

/**
 * The emit gate in front of `onUserRange`: passes a user range unless muted, and drops a range identical
 * to the last one emitted (a pinned edge re-reports the same window).
 */
export function createRangeGate(emit: (min: number, max: number) => void) {
  let last = '';
  return {
    user(min: number, max: number): void {
      if (muted > 0) return;
      const key = `${min}|${max}`;
      if (key === last) return;
      last = key;
      emit(min, max);
    },
  };
}

/** The TVLC scale margins (12% above, 8% below the data); flat data gets a unit band around its value. */
const pad = (lo: number, hi: number): Range => {
  const span = hi - lo || Math.abs(hi) || 1;
  return { min: lo - span * 0.08, max: hi + span * 0.12 };
};

export function interact(o: InteractOpts = {}): Interact {
  const yKey = o.yScale ?? 'y';
  const minSpan = o.minSpan ?? 60;
  let self: uPlot | null = null;
  let locked = false;
  let busy = false; // our own gesture writes: the x-change refit must not undo them
  let gate: ReturnType<typeof createRangeGate> | null = null;
  let pinch: { dist: number; mid: number; min: number; max: number } | null = null;
  let drag: { x: number; y: number; min: number; max: number; yMin: number; yMax: number; w: number; h: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();

  const fitY = (u: uPlot) => {
    const { min, max } = u.scales.x;
    const xs = u.data[0] as ArrayLike<number>;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1; i < u.series.length; i++) {
      const s = u.series[i]!;
      if (!s.show || s.scale !== yKey) continue;
      const ys = u.data[i] as ArrayLike<number | null>;
      for (let j = 0; j < xs.length; j++) {
        const t = xs[j]!;
        const v = ys[j];
        if (v == null || t < min! || t > max!) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (lo > hi) return;
    const r = o.yRange ? o.yRange(u, lo, hi) : pad(lo, hi);
    u.setScale(yKey, r);
  };

  /**
   * One gesture commit: x to `x`, y to `y` (default: its current window). Pinning y in the same batch
   * stops uPlot's own autoscale, which would otherwise re-range y on every x write.
   */
  const write = (u: uPlot, x: Range, y?: Range) => {
    const cur = u.scales[yKey];
    const yr = y ?? (cur.min != null && cur.max != null ? { min: cur.min, max: cur.max } : null);
    busy = true;
    try {
      u.batch(() => {
        u.setScale('x', x);
        if (yr) u.setScale(yKey, yr);
      });
    } finally {
      busy = false;
    }
  };

  /** Writes an x window as a gesture: the emit happens once, after the write. */
  const setX = (u: uPlot, min: number, max: number) => {
    write(u, { min, max });
    gate?.user(min, max);
  };

  const zoomAt = (u: uPlot, at: number, factor: number, base: Range) => {
    const span = (base.max - base.min) * factor;
    if (span < minSpan) return;
    const k = (at - base.min) / (base.max - base.min);
    setX(u, at - span * k, at + span * (1 - k));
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
    const span = drag.max - drag.min;
    const dv = ((e.clientX - drag.x) / drag.w) * span;
    let y: Range | undefined;
    if (o.panY) {
      const yspan = drag.yMax - drag.yMin;
      const dy = ((e.clientY - drag.y) / drag.h) * yspan;
      y = { min: drag.yMin + dy, max: drag.yMax + dy };
    }
    write(u, { min: drag.min - dv, max: drag.max - dv }, y);
    gate?.user(u.scales.x.min!, u.scales.x.max!);
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) drag = null;
  };

  const onDouble = () => {
    const u = self;
    if (!u || locked) return;
    const r = o.fit ? o.fit(u) : fullExtent(u);
    if (!r) return;
    setX(u, r.min, r.max);
    fitY(u);
  };

  const fullExtent = (u: uPlot): Range | null => {
    const xs = u.data[0] as ArrayLike<number> | undefined;
    if (!xs || xs.length === 0) return null;
    return { min: xs[0]!, max: xs[xs.length - 1]! };
  };

  return {
    plugin: {
      hooks: {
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
        setScale(u, key) {
          // A programmatic x window (timeframe, pair, peer mirror) re-arms y; gesture writes do not.
          if (key === 'x' && !busy) fitY(u);
        },
        destroy(u) {
          u.over.removeEventListener('wheel', onWheel);
          u.over.removeEventListener('pointerdown', onDown);
          u.over.removeEventListener('pointermove', onMove);
          u.over.removeEventListener('pointerup', onUp);
          u.over.removeEventListener('pointercancel', onUp);
          u.over.removeEventListener('dblclick', onDouble);
          pointers.clear();
          self = null;
          gate = null;
        },
      },
    },
    lock(on) {
      locked = on;
      if (on) {
        pointers.clear();
        drag = null;
        pinch = null;
      }
    },
    rearm() {
      if (self) fitY(self);
    },
  };
}
