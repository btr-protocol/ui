// Sankey: two columns of nodes joined by value-weighted ribbons. SVG bars/ribbons, SVG labels drawn
// inside the plot over the ribbon ends, so the rails sit flush with the container's edges;
// both columns share one px-per-value scale, so a source bar and a sink bar mean the same money.
// Unpriced links are counted by the caller's table, never drawn as a zero-width ribbon.
import { useState } from "preact/hooks";
import { cn } from "../lib/cn";
import {
  type SankeyLink,
  type SankeySide,
  orderSides,
  placeLabels,
  sankeyLayout,
} from "./sankeyMath";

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
  /** Hover / click identity of a ribbon, so a side table can follow it. Hover ends when the
   *  pointer leaves the ribbon; a click pins (`selected`), and `onSelect(null)` asks to unpin
   *  (click on empty plot, Escape). */
  onHover?: (id: string | null) => void;
  onSelect?: (id: string | null) => void;
  /** The pinned ribbon, outlined; hover still previews others over it. */
  selected?: string | null;
  /** Accessible summary: what the two columns and the ribbons are. */
  label: string;
  className?: string;
}

const HEAD = 16;
const OPACITY = { idle: 0.32, hover: 0.7, dim: 0.08 } as const;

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
  onSelect,
  selected = null,
  label,
  className,
}: SankeyProps) {
  const [hover, setHover] = useState<string | null>(null);
  // A poll can replace the links under the pointer: an id that no longer exists must not dim the
  // whole chart or leave the caller's table describing a vanished pair.
  const [walk, setWalk] = useState<number | null>(null);
  const top = heads ? HEAD : 0;
  const sides = orderSides(left, right, links, { last });
  const g = sankeyLayout(sides.left, sides.right, links, width, height - top);
  const color = new Map([...sides.left, ...sides.right].map((n) => [n.id, n.color]));
  const fill = ribbonColor ?? ((l: SankeyLink) => color.get(l.from) ?? "currentColor");
  // The caption and the node labels share one anchor per rail: the bar's inner edge plus a pad.
  const xOf = (rail: 0 | 1, x: number) => (rail === 0 ? x + 4 : x - 4);
  const anchor = (rail: 0 | 1) => (rail === 0 ? "start" : "end");
  // Text over ribbons: a background halo keeps it legible at any ribbon opacity; it never eats clicks.
  const TEXT = "pointer-events-none fill-current stroke-bg-1 text-2xs";
  const halo = { "paint-order": "stroke", "stroke-width": 3, "stroke-linejoin": "round" } as const;
  const ids = g.ribbons.map((r) => r.id);
  const known = (id: string | null): id is string => id != null && ids.includes(id);
  const active = known(hover) ? hover : known(selected) ? selected : null;
  const walked =
    walk != null && ids.length > 0 ? ids[((walk % ids.length) + ids.length) % ids.length]! : null;
  const hot = active ?? walked;
  const clear = () => {
    setHover(null);
    setWalk(null);
    onHover?.(null);
  };
  const unpin = () => known(selected) && onSelect?.(null);
  const step = (d: number) => {
    const next = walk == null ? (d > 0 ? 0 : ids.length - 1) : walk + d;
    setWalk(next);
    onHover?.(ids[((next % ids.length) + ids.length) % ids.length]!);
  };
  const canWalk = ids.length > 0 && (!!onHover || !!onSelect);
  return (
    <div className={cn("relative min-h-0 w-full", className)} style={{ height }}>
      <svg
        role="group"
        aria-label={`${label}. ${
          canWalk ? "Use the arrow keys to step through the flows, Enter to pin one." : ""
        }`}
        width={width}
        height={height}
        className="overflow-visible focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        tabIndex={canWalk ? 0 : undefined}
        onPointerLeave={clear}
        onBlur={clear}
        onClick={unpin}
        onKeyDown={(e) => {
          if (!canWalk) return;
          if (e.key === "ArrowDown" || e.key === "ArrowRight") {
            e.preventDefault();
            step(1);
          } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
            e.preventDefault();
            step(-1);
          } else if ((e.key === "Enter" || e.key === " ") && walked) {
            e.preventDefault();
            onSelect?.(walked);
          } else if (e.key === "Escape") {
            clear();
            unpin();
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
            const on = hot == null || hot === r.id;
            const color = fill({ id: r.id, from: r.from, to: r.to, value: r.value });
            const pinned = r.id === selected;
            return (
              <path
                key={r.id}
                d={r.d}
                fill={color}
                fillOpacity={hot === r.id ? OPACITY.hover : on ? OPACITY.idle : OPACITY.dim}
                stroke={pinned ? color : undefined}
                strokeWidth={pinned ? 1.5 : undefined}
                className="cursor-pointer transition-[fill-opacity]"
                onPointerEnter={() => {
                  setHover(r.id);
                  onHover?.(r.id);
                }}
                onPointerLeave={() => {
                  setHover(null);
                  onHover?.(null);
                }}
                onClick={(e) => {
                  // Click toggles the pin; the plot's own click (empty space) clears it.
                  e.stopPropagation();
                  onSelect?.(pinned ? null : r.id);
                }}
              />
            );
          })}
        </g>
        {[g.left, g.right].map((side, i) => (
          <g key={i} transform={top ? `translate(0 ${top})` : undefined}>
            {side.map((n) => (
              <rect
                key={n.id}
                x={n.x}
                y={n.y}
                width={n.width}
                height={n.height}
                rx={1.5}
                fill={n.color ?? "currentColor"}
                className="text-fg-2"
              />
            ))}
            {placeLabels(side, height - top, i === 0 ? "left" : "right").map(
              ({ id, x, y, label: text }) => (
                <text
                  key={id}
                  x={xOf(i as 0 | 1, x)}
                  y={y}
                  dominant-baseline="middle"
                  text-anchor={anchor(i as 0 | 1)}
                  className={`${TEXT} font-medium text-fg-1`}
                  {...halo}
                >
                  {text}
                </text>
              ),
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
