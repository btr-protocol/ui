// Sankey layout: two columns (a source total and a sink total), ribbons weighted by value.
// Pure and exported so the geometry is testable without a browser; the component only paints.

export interface SankeySide {
  id: string;
  label: string;
  /** Palette role of the node bar (callers pass theme colours, never hex here). */
  color?: string;
}

export interface SankeyLink {
  id: string;
  from: string;
  to: string;
  /** Priced notional. null = unpriced: the link is counted in the table, not drawn as zero width. */
  value: number | null;
}

export interface SankeyNodeBox {
  id: string;
  label: string;
  color?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SankeyRibbon {
  id: string;
  from: string;
  to: string;
  value: number;
  /** Pixel thickness at the source end. */
  thickness: number;
  d: string;
}

export interface SankeyGeometry {
  left: SankeyNodeBox[];
  right: SankeyNodeBox[];
  ribbons: SankeyRibbon[];
  leftTotal: number;
  rightTotal: number;
  /** Pixels per USD, the one scale both columns share. */
  scale: number;
}

/** A plot that cannot hold its own labels and bars: draw nothing rather than inside-out geometry. */
const EMPTY: SankeyGeometry = { left: [], right: [], ribbons: [], leftTotal: 0, rightTotal: 0, scale: 0 };

const sum = (m: Map<string, number>, id: string): number => m.get(id) ?? 0;
const MIN_BAR = 1;

/**
 * Lay out two columns in `width` x `height`. The scale is shared by both columns: a swap puts the
 * same notional into one source leg and one sink leg, so the two totals agree in the data and the
 * bars stay comparable. Unpriced links are excluded (never a 0-width bar).
 *
 * Every bar is at least 1 px, so the scale is solved against the FLOORED pixel heights rather than
 * against the dollars alone: the rail the floors produce is what has to fit, and a sub-pixel tail
 * of many tiny nodes must not push the last node into the caption.
 */
export function sankeyLayout(
  left: readonly SankeySide[],
  right: readonly SankeySide[],
  links: readonly SankeyLink[],
  width: number,
  height: number,
  opts: { nodeWidth?: number; gap?: number; label?: number } = {},
): SankeyGeometry {
  const nodeWidth = opts.nodeWidth ?? 8;
  const gap = opts.gap ?? 8;
  // Optional outer label gutter (default none: labels sit inside, over the ribbon ends, so the
  // rails touch the container's edges); never more than half the plot.
  const label = Math.max(0, Math.min(opts.label ?? 0, (width - nodeWidth) / 2));
  const priced = links.filter(
    (l): l is SankeyLink & { value: number } => l.value != null && Number.isFinite(l.value) && l.value > 0,
  );
  const lt = new Map<string, number>();
  const rt = new Map<string, number>();
  for (const l of priced) {
    lt.set(l.from, sum(lt, l.from) + l.value);
    rt.set(l.to, sum(rt, l.to) + l.value);
  }
  const leftTotal = [...lt.values()].reduce((a, b) => a + b, 0);
  const rightTotal = [...rt.values()].reduce((a, b) => a + b, 0);
  if (!(width > 0) || !(height > 0) || left.length === 0 || right.length === 0) return EMPTY;

  // Bar height from the node's own priced total, floored at a hairline; its ribbons stack by the
  // same values, so they always fit inside it (a sub-pixel ribbon is drawn thin, not widened).
  const heightsOf = (side: readonly SankeySide[], totals: Map<string, number>, s: number): Map<string, number> => {
    const h = new Map<string, number>();
    for (const n of side) h.set(n.id, Math.max(MIN_BAR, sum(totals, n.id) * s));
    return h;
  };
  const railHeight = (side: readonly SankeySide[], h: Map<string, number>) =>
    [...h.values()].reduce((a, b) => a + b, 0) + gap * Math.max(0, side.length - 1);
  const fits = (s: number) =>
    railHeight(left, heightsOf(left, lt, s)) <= height &&
    railHeight(right, heightsOf(right, rt, s)) <= height;
  // The floors alone can exceed a short plot: then there is no scale that fits, and nothing is
  // drawn (the caller's table still carries every figure).
  if (!fits(0)) return EMPTY;
  // Largest scale whose floored rails still fit; monotone in s, so bisect.
  let lo = 0;
  let hi = Math.min(
    leftTotal > 0 ? height / leftTotal : 0,
    rightTotal > 0 ? height / rightTotal : 0,
  );
  if (hi <= 0) return EMPTY;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  const scale = lo;
  const lHeights = heightsOf(left, lt, scale);
  const rHeights = heightsOf(right, rt, scale);
  const xL = label;
  const xR = width - label - nodeWidth;
  // Ribbons need room between the rails; a sliver draws nothing rather than inverted geometry.
  if (!(xR - xL > 2 * nodeWidth)) return EMPTY;
  const place = (side: readonly SankeySide[], h: Map<string, number>, x: number): SankeyNodeBox[] => {
    let y = 0;
    return side.map((n) => {
      const box = { ...n, x, y, width: nodeWidth, height: h.get(n.id) ?? MIN_BAR };
      y += box.height + gap;
      return box;
    });
  };
  const lBoxes = place(left, lHeights, xL);
  const rBoxes = place(right, rHeights, xR);
  const byId = (boxes: SankeyNodeBox[]) => new Map(boxes.map((b) => [b.id, b]));
  const lb = byId(lBoxes);
  const rb = byId(rBoxes);
  // Each end stacks its ribbons in the order of the OTHER end's bars: siblings never cross at a bar.
  const li = new Map(lBoxes.map((b, i) => [b.id, i]));
  const ri = new Map(rBoxes.map((b, i) => [b.id, i]));
  const at = (m: Map<string, number>, id: string) => m.get(id) ?? Infinity;
  const offsets = (key: (l: SankeyLink) => string, other: (l: SankeyLink) => number) => {
    const off = new Map<string, number>();
    const y = new Map<SankeyLink, number>();
    for (const l of [...priced].sort((a, b) => other(a) - other(b) || a.id.localeCompare(b.id))) {
      const k = key(l);
      y.set(l, off.get(k) ?? 0);
      off.set(k, (off.get(k) ?? 0) + l.value * scale);
    }
    return y;
  };
  const yFrom = offsets((l) => l.from, (l) => at(ri, l.to));
  const yTo = offsets((l) => l.to, (l) => at(li, l.from));
  const ribbons: SankeyRibbon[] = [];
  for (const l of priced) {
    const s = lb.get(l.from);
    const t = rb.get(l.to);
    if (!s || !t) continue;
    const th = l.value * scale;
    const y0 = s.y + yFrom.get(l)!;
    const y1 = t.y + yTo.get(l)!;
    const mx = (s.x + s.width + t.x) / 2;
    ribbons.push({
      id: l.id,
      from: l.from,
      to: l.to,
      value: l.value,
      thickness: th,
      d: `M${s.x + s.width},${y0} C${mx},${y0} ${mx},${y1} ${t.x},${y1} L${t.x},${y1 + th} C${mx},${y1 + th} ${mx},${y0 + th} ${s.x + s.width},${y0 + th} Z`,
    });
  }
  return { left: lBoxes, right: rBoxes, ribbons, leftTotal, rightTotal, scale };
}

const pricedOf = (links: readonly SankeyLink[]) =>
  links.filter((l): l is SankeyLink & { value: number } => l.value != null && Number.isFinite(l.value) && l.value > 0);

/** Value-weighted ribbon crossings of an ordering: two ribbons cross when their ends swap order. */
export function crossings(left: readonly SankeySide[], right: readonly SankeySide[], links: readonly SankeyLink[]): number {
  const li = new Map(left.map((n, i) => [n.id, i]));
  const ri = new Map(right.map((n, i) => [n.id, i]));
  const ls = pricedOf(links).filter((l) => li.has(l.from) && ri.has(l.to));
  let c = 0;
  for (let i = 0; i < ls.length; i++)
    for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i]!;
      const b = ls[j]!;
      if ((li.get(a.from)! - li.get(b.from)!) * (ri.get(a.to)! - ri.get(b.to)!) < 0) c += a.value * b.value;
    }
  return c;
}

/**
 * Order both rails so the biggest flows face each other and ribbons cross as little as possible:
 * start from each rail sorted by its total (ties by id), then alternate barycentric passes (a node
 * moves to the value-weighted mean position of its partners) and keep the ordering with the least
 * weighted crossings. Deterministic. `last` (e.g. a Rest bucket) stays at the bottom of both rails.
 */
export function orderSides(
  left: readonly SankeySide[],
  right: readonly SankeySide[],
  links: readonly SankeyLink[],
  opts: { last?: string; passes?: number } = {},
): { left: SankeySide[]; right: SankeySide[] } {
  const priced = pricedOf(links);
  const total = (end: 'from' | 'to') => {
    const m = new Map<string, number>();
    for (const l of priced) m.set(l[end], (m.get(l[end]) ?? 0) + l.value);
    return m;
  };
  const pin = (a: SankeySide, b: SankeySide) => Number(a.id === opts.last) - Number(b.id === opts.last);
  const byTotal = (side: readonly SankeySide[], t: Map<string, number>) =>
    [...side].sort((a, b) => pin(a, b) || (t.get(b.id) ?? 0) - (t.get(a.id) ?? 0) || a.id.localeCompare(b.id));
  // Barycentre of `side` against the fixed order of the other rail; a node with no partner keeps its place.
  const sweep = (side: SankeySide[], fixed: SankeySide[], mine: 'from' | 'to') => {
    const pos = new Map(fixed.map((n, i) => [n.id, i]));
    const other = mine === 'from' ? 'to' : 'from';
    const bary = new Map<string, number>();
    side.forEach((n, i) => {
      let w = 0;
      let s = 0;
      for (const l of priced)
        if (l[mine] === n.id && pos.has(l[other])) {
          w += l.value;
          s += l.value * pos.get(l[other])!;
        }
      bary.set(n.id, w > 0 ? s / w : i);
    });
    const rank = new Map(side.map((n, i) => [n.id, i]));
    return [...side].sort((a, b) => pin(a, b) || bary.get(a.id)! - bary.get(b.id)! || rank.get(a.id)! - rank.get(b.id)!);
  };
  let l = byTotal(left, total('from'));
  let r = byTotal(right, total('to'));
  let best = { left: l, right: r, c: crossings(l, r, priced) };
  for (let i = 0; i < (opts.passes ?? 8) && best.c > 0; i++) {
    if (i % 2 === 0) r = sweep(r, l, 'to');
    else l = sweep(l, r, 'from');
    const c = crossings(l, r, priced);
    if (c < best.c) best = { left: l, right: r, c };
  }
  return { left: best.left, right: best.right };
}

export interface SankeyLabel {
  id: string;
  label: string;
  /** The text anchor: the bar's inner edge, facing the ribbons (the component adds its own pad). */
  x: number;
  y: number;
}

const LABEL_LINE = 11;

/**
 * One line per label, centred on its own band, never two on top of each other. The tail of a rail
 * is a run of 1 px nodes, so labels are spread in two passes: down from the top (no overlap), then
 * up from the plot's bottom (no label pushed out), which keeps the LAST nodes labelled instead of
 * dropping them. Only when the rail holds more lines than the plot does a label get dropped, from
 * the smallest bands first (the list order is the rail's, biggest first, `last` bucket at the end).
 */
export function placeLabels(
  nodes: readonly SankeyNodeBox[],
  height: number,
  rail: 'left' | 'right',
): SankeyLabel[] {
  const room = Math.max(0, Math.floor(height / LABEL_LINE));
  // Keep the biggest bands when the rail cannot hold a line each.
  const keep = new Set(
    [...nodes].sort((a, b) => b.height - a.height).slice(0, room).map((n) => n.id),
  );
  const shown = nodes.filter((n) => keep.has(n.id));
  const ys = shown.map((n) => n.y + n.height / 2);
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i]!, LABEL_LINE / 2, i ? ys[i - 1]! + LABEL_LINE : -Infinity);
  for (let i = ys.length - 1; i >= 0; i--)
    ys[i] = Math.min(ys[i]!, height - LABEL_LINE / 2, i < ys.length - 1 ? ys[i + 1]! - LABEL_LINE : Infinity);
  // Inside the plot: the left rail's text starts at the bar's right edge, the right rail's ends at its left one.
  return shown.map((n, i) => ({ id: n.id, label: n.label, x: rail === 'left' ? n.x + n.width : n.x, y: ys[i]! }));
}
