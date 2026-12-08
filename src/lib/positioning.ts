import type { JSX } from 'preact';

export type Position = 'top' | 'bottom' | 'left' | 'right';

/** THE gap (px) between a trigger and its panel. Every placement uses it; no caller can pass its own. */
export const POPOVER_GAP = 4;

/** Least distance (px) a placed panel keeps from the viewport edge. */
export const VIEWPORT_PAD = 8;

/** Max-width of any panel: the viewport less the pad on both sides. */
export const PANEL_FIT = `calc(100vw - ${2 * VIEWPORT_PAD}px)`;

/** Arrow box side (px). It straddles the panel edge: it reaches `ARROW / 2` into the gap, so
 *  ARROW / 2 must stay <= POPOVER_GAP (tested). */
export const ARROW = 8;

/** The arrow stays this far (px) from a panel corner, so it never sits on the rounded edge. */
const ARROW_INSET = 12;

const OPPOSITE: Record<Position, Position> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

const MIN_H = 64;

export interface Placement {
  left: number;
  top: number;
  /** Side actually used: flipped when the asked one lacks room. */
  side: Position;
  /** Set when neither side fits the panel: the panel scrolls instead of covering the trigger. */
  maxHeight?: number;
  /** Arrow centre (px) along the panel edge that faces the trigger, kept inside the panel. */
  arrow: number;
}

/** Keeps a span of `span` px inside [VIEWPORT_PAD, vmax - VIEWPORT_PAD]: the one viewport clamp. */
export function clampSpan(v: number, span: number, vmax: number) {
  return Math.max(VIEWPORT_PAD, Math.min(v, vmax - span - VIEWPORT_PAD));
}

/**
 * Place a MEASURED panel next to its trigger: flip to the opposite side when the asked one lacks
 * room (never slide over the trigger), then shift along the cross axis to stay on screen.
 * Left/right fall back to bottom/top when neither fits horizontally.
 */
export function placePanel(
  trigger: DOMRect,
  size: { w: number; h: number },
  side: Position,
): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const room = (s: Position) =>
    s === 'top'
      ? trigger.top - VIEWPORT_PAD
      : s === 'bottom'
        ? vh - trigger.bottom - VIEWPORT_PAD
        : s === 'left'
          ? trigger.left - VIEWPORT_PAD
          : vw - trigger.right - VIEWPORT_PAD;
  const need = (s: Position) =>
    (s === 'top' || s === 'bottom' ? size.h : size.w) + POPOVER_GAP;
  let used = side;
  if (room(used) < need(used) && room(OPPOSITE[used]) > room(used)) used = OPPOSITE[used];
  if (room(used) < need(used) && (used === 'left' || used === 'right')) {
    used = room('bottom') >= room('top') ? 'bottom' : 'top';
  }
  const vertical = used === 'top' || used === 'bottom';
  const avail = room(used) - POPOVER_GAP;
  // Floor keeps a squeezed panel scrollable instead of collapsing to nothing; side panels are
  // bounded by the viewport height.
  const h = Math.min(
    size.h,
    Math.max(vertical ? avail : vh - 2 * VIEWPORT_PAD, MIN_H),
  );
  // Arrow: aim at the trigger's centre, clamped so it stays inside the panel's edge.
  const aim = (v: number, span: number) => Math.max(ARROW_INSET, Math.min(v, span - ARROW_INSET));
  let left: number;
  let top: number;
  let arrow: number;
  if (vertical) {
    left = clampSpan(trigger.left + trigger.width / 2 - size.w / 2, size.w, vw);
    top = used === 'top' ? trigger.top - POPOVER_GAP - h : trigger.bottom + POPOVER_GAP;
    arrow = aim(trigger.left + trigger.width / 2 - left, size.w);
  } else {
    top = clampSpan(trigger.top + trigger.height / 2 - h / 2, h, vh);
    left = used === 'left' ? trigger.left - POPOVER_GAP - size.w : trigger.right + POPOVER_GAP;
    arrow = aim(trigger.top + trigger.height / 2 - top, h);
  }
  return { left, top, side: used, maxHeight: h < size.h ? h : undefined, arrow };
}

export function getArrowStyles(pos: Position, useBorder = true, at?: number): JSX.CSSProperties {
  const baseStyle: JSX.CSSProperties = {
    position: 'absolute',
    width: `${ARROW}px`,
    height: `${ARROW}px`,
  };

  if (!useBorder) {
    return { ...baseStyle, borderStyle: 'solid' };
  }

  // Centred on the panel edge: the box reaches ARROW / 2 into the gap, never onto the trigger.
  const half = `${-ARROW / 2}px`;
  const across = at === undefined ? '50%' : `${at}px`;
  const arrow = {
    top: { bottom: half, left: across, marginLeft: half, borderTop: 'none', borderLeft: 'none' },
    bottom: { top: half, left: across, marginLeft: half, borderBottom: 'none', borderRight: 'none' },
    left: { right: half, top: across, marginTop: half, borderBottom: 'none', borderLeft: 'none' },
    right: { left: half, top: across, marginTop: half, borderTop: 'none', borderRight: 'none' },
  };

  return { ...baseStyle, ...arrow[pos] };
}
