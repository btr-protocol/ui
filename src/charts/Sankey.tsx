// Sankey: two columns of nodes joined by value-weighted ribbons. SVG bars/ribbons, SVG labels drawn
// inside the plot over the ribbon ends, so the rails sit flush with the container's edges;
// both columns share one px-per-value scale, so a source bar and a sink bar mean the same money.
// Unpriced links are counted by the caller's table, never drawn as a zero-width ribbon.
//
// Selection is a caller-owned multi-select set: a ribbon by its link id, a node by its side key
// (`s:ID` on the left rail, `t:ID` on the right), so one asset sold and bought stays two items.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { cn } from '../lib/cn';
import {
  type SankeyLink,
  type SankeySide,
  orderSides,
  placeLabels,
  sankeyLayout,
} from './sankeyMath';
import { MARK_DIM, MARK_FILL, MARK_LABEL, MARK_STROKE } from './marks';

/** The selection key of a node: `s:` on the sold (left) rail, `t:` on the bought (right) rail. */
export const sankeyNodeKey = (rail: 0 | 1, id: string): string => `${rail === 0 ? 's' : 't'}:${id}`;

export interface SankeyProps {
  left: readonly SankeySide[];
  right: readonly SankeySide[];
  links: readonly SankeyLink[];
  /** Height of the plot in px; width follows the container (use a measured wrapper). */
  width: number;
  height: number;
  /** Ribbon fill; defaults to the source node's colour. */
  ribbonColor?: (link: SankeyLink) => string;
  /** Column captions ("Sold", "Bought"), drawn inside at the node labels' own x anchor. */
  heads?: readonly [string, string];
  /** Node id kept at the bottom of both rails (a Rest bucket); the rest are ordered by `orderSides`. */
  last?: string;
  /** Hover preview of a ribbon (fine pointers only), so a side table can follow it. */
  onHover?: (id: string | null) => void;
  /** A ribbon id lit from outside (a side table's hovered row), OR'd with the pointer's own hover. */
  hovered?: string | null;
  /** Tap/click/Enter toggles an item: a ribbon id or a node key ({@link sankeyNodeKey}). Empty
   *  space does nothing. A pointer click passes its event, so a caller can read ctrl/cmd. */
  onToggle?: (id: string, e?: MouseEvent) => void;
  /** Escape. */
  onClear?: () => void;
  /** Selected ribbon ids and node keys; a non-empty set dims everything it does not touch. */
  selected?: ReadonlySet<string>;
  /** A control drawn beside one node (the drill chip); return null for the rest. */
  nodeAction?: (key: string, label: string) => ComponentChildren;
  /** Accessible summary: what the two columns and the ribbons are. */
  label: string;
  className?: string;
}

const HEAD = 16;
const NONE: ReadonlySet<string> = new Set();
const fine = (e: PointerEvent) => e.pointerType === 'mouse';

export function Sankey({
  left,
  right,
  links,
  width,
  height,
  ribbonColor,
  heads,
  last,
  onHover,
  hovered: held = null,
  onToggle,
  onClear,
  selected = NONE,
  nodeAction,
  label,
  className,
}: SankeyProps) {
  const [hover, setHover] = useState<string | null>(null);
  const [walk, setWalk] = useState<number | null>(null);
  const top = heads ? HEAD : 0;
  const sides = orderSides(left, right, links, { last });
  const g = sankeyLayout(sides.left, sides.right, links, width, height - top);
  const color = new Map([...sides.left, ...sides.right].map((n) => [n.id, n.color]));
  const fill = ribbonColor ?? ((l: SankeyLink) => color.get(l.from) ?? 'currentColor');
  // The caption and the node labels share one anchor per rail: the bar's inner edge plus a pad.
  const xOf = (rail: 0 | 1, x: number) => (rail === 0 ? x + 4 : x - 4);
  const anchor = (rail: 0 | 1) => (rail === 0 ? 'start' : 'end');
  // Text over ribbons: a background halo keeps it legible at any ribbon opacity; it never eats clicks.
  const TEXT = 'pointer-events-none fill-current stroke-bg-1 text-2xs';
  const halo = { 'paint-order': 'stroke', 'stroke-width': 3, 'stroke-linejoin': 'round' } as const;
  const ids = g.ribbons.map((r) => r.id);
  // A poll can replace the links under the pointer: an id that no longer exists must not dim.
  const hovered = hover != null && ids.includes(hover) ? hover : null;
  const walked =
    walk != null && ids.length > 0 ? ids[((walk % ids.length) + ids.length) % ids.length]! : null;
  // A lit ribbon (the pointer's, a side table's, the keyboard's walk) fades every other ribbon, as a selection does.
  const isLit = (id: string) => held === id || hovered === id || walked === id;
  const focused = ids.some(isLit);
  const touches = (r: { id: string; from: string; to: string }) =>
    selected.has(r.id) ||
    selected.has(sankeyNodeKey(0, r.from)) ||
    selected.has(sankeyNodeKey(1, r.to));
  const any = [...selected].some(
    (k) =>
      ids.includes(k) ||
      g.ribbons.some((r) => k === sankeyNodeKey(0, r.from) || k === sankeyNodeKey(1, r.to)),
  );
  const clear = () => {
    setHover(null);
    setWalk(null);
    onHover?.(null);
  };
  const step = (d: number) => {
    const next = walk == null ? (d > 0 ? 0 : ids.length - 1) : walk + d;
    setWalk(next);
    onHover?.(ids[((next % ids.length) + ids.length) % ids.length]!);
  };
  const canWalk = ids.length > 0 && (!!onHover || !!onToggle);
  const nodeLabel = new Map([...g.left, ...g.right].map((n) => [n.id, n.label]));
  return (
    <div className={cn('relative min-h-0 w-full', className)} style={{ height }}>
      <svg
        role="listbox"
        aria-multiselectable="true"
        aria-label={`${label}. ${
          canWalk
            ? 'Use the arrow keys to step through the flows, Enter to select, Escape to clear.'
            : ''
        }`}
        aria-activedescendant={walked ? `sk-${walked}` : undefined}
        width={width}
        height={height}
        className="overflow-visible outline-none"
        tabIndex={canWalk ? 0 : undefined}
        onPointerLeave={clear}
        onBlur={clear}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            clear();
            onClear?.();
            return;
          }
          if (!canWalk) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault();
            step(1);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            step(-1);
          } else if ((e.key === 'Enter' || e.key === ' ') && walked) {
            e.preventDefault();
            onToggle?.(walked);
          }
        }}
      >
        {heads &&
          [g.left[0], g.right[0]].map(
            (n, i) =>
              n && (
                <text
                  key={`h${i}`}
                  x={xOf(i as 0 | 1, i === 0 ? n.x + n.width : n.x)}
                  y={HEAD / 2}
                  dominant-baseline="middle"
                  text-anchor={anchor(i as 0 | 1)}
                  className={`${TEXT} uppercase tracking-wide text-fg-3`}
                  {...halo}
                >
                  {heads[i]}
                </text>
              ),
          )}
        <g transform={top ? `translate(0 ${top})` : undefined}>
          {g.ribbons.map((r) => {
            const color = fill({ id: r.id, from: r.from, to: r.to, value: r.value });
            const on = touches(r);
            const lit = isLit(r.id);
            const dim = focused || (any && !on);
            return (
              <g key={r.id}>
                <path
                  d={r.d}
                  fill={color}
                  fillOpacity={lit ? MARK_FILL.hover : dim ? MARK_FILL.dim : MARK_FILL.idle}
                  stroke={selected.has(r.id) || walked === r.id ? 'currentColor' : undefined}
                  strokeWidth={selected.has(r.id) ? MARK_STROKE : walked === r.id ? 1 : undefined}
                  strokeDasharray={walked === r.id && !selected.has(r.id) ? '3 2' : undefined}
                  className="pointer-events-none text-fg-0 transition-[fill-opacity]"
                />
                {/* The hit target: the ribbon plus a transparent 16 px stroke, so a hairline is tappable. */}
                <path
                  id={`sk-${r.id}`}
                  role="option"
                  aria-selected={selected.has(r.id)}
                  aria-label={`${nodeLabel.get(r.from) ?? r.from} to ${nodeLabel.get(r.to) ?? r.to}`}
                  d={r.d}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={16}
                  className="cursor-pointer"
                  onPointerEnter={(e) => {
                    if (!fine(e)) return;
                    setHover(r.id);
                    onHover?.(r.id);
                  }}
                  onPointerLeave={(e) => {
                    if (!fine(e)) return;
                    setHover(null);
                    onHover?.(null);
                  }}
                  onClick={(e) => onToggle?.(r.id, e)}
                />
              </g>
            );
          })}
        </g>
        {[g.left, g.right].map((side, i) => (
          <g key={i} transform={top ? `translate(0 ${top})` : undefined}>
            {side.map((n) => {
              const key = sankeyNodeKey(i as 0 | 1, n.id);
              const sel = selected.has(key);
              return (
                <rect
                  key={n.id}
                  role="option"
                  aria-selected={sel}
                  aria-label={`${n.label} ${i === 0 ? 'sold' : 'bought'}`}
                  x={n.x}
                  y={n.y}
                  width={n.width}
                  height={n.height}
                  rx={1.5}
                  fill={n.color ?? 'currentColor'}
                  fillOpacity={any && !sel ? MARK_DIM : 1}
                  stroke={sel ? 'currentColor' : undefined}
                  strokeWidth={sel ? MARK_STROKE : undefined}
                  // Keyboard focus shows on the node itself (dashed stroke), never as a ring on the plot.
                  className="cursor-pointer text-fg-0 outline-none focus-visible:[stroke-dasharray:3_2] focus-visible:[stroke-width:2px] focus-visible:[stroke:currentColor]"
                  tabIndex={onToggle ? 0 : undefined}
                  onClick={(e) => onToggle?.(key, e)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    // The plot's own Enter toggles the walked ribbon: this one is the node's.
                    e.preventDefault();
                    e.stopPropagation();
                    onToggle?.(key);
                  }}
                />
              );
            })}
            {placeLabels(side, height - top, i === 0 ? 'left' : 'right').map(
              ({ id, x, y, label: text }) => (
                <text
                  key={id}
                  x={xOf(i as 0 | 1, x)}
                  y={y}
                  dominant-baseline="middle"
                  text-anchor={anchor(i as 0 | 1)}
                  className={`${TEXT} ${MARK_LABEL}`}
                  {...halo}
                >
                  {text}
                </text>
              ),
            )}
          </g>
        ))}
      </svg>
      {nodeAction &&
        [g.left, g.right].flatMap((side, i) =>
          side.map((n) => {
            const action = nodeAction(sankeyNodeKey(i as 0 | 1, n.id), n.label);
            if (!action) return null;
            // Past the node's label on the inner side, vertically centred, kept inside the plot.
            const pad = n.label.length * 6 + 12;
            const y = Math.min(Math.max(n.y + top + n.height / 2, 14), height - 14);
            return (
              <div
                key={`a${i}${n.id}`}
                className="absolute -translate-y-1/2"
                style={
                  i === 0
                    ? { left: n.x + n.width + pad, top: y }
                    : { right: width - n.x + pad, top: y }
                }
              >
                {action}
              </div>
            );
          }),
        )}
    </div>
  );
}
