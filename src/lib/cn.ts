import type { Signal } from '@preact/signals';

export type ClassValue =
  | string
  | number
  | bigint
  | boolean
  | undefined
  | null
  | { [key: string]: boolean }
  | ClassValue[]
  | Signal<string | number | bigint | boolean | undefined | null>
  | Signal<ClassValue>;

// Conflict groups of the utilities kit + front actually override (audited against tailwind-merge over the
// full kit + front suites, 2026-11-24). A class outside these groups is never dropped, only deduped.
// ponytail: hand-kept groups; a new override family (e.g. translate, grid-cols) needs a row here + a cn.test case.
const SIZE = /^text-(?:3xs|2xs|xs|sm|base|lg|[2-9]?xl|\[[\d.]+(?:px|rem|em|%)\])$/;
const WEIGHT = /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/;
const DISPLAY = /^(?:block|inline-block|inline|flex|inline-flex|grid|inline-grid|hidden|contents|table|flow-root)$/;
const POSITION = /^(?:static|fixed|absolute|relative|sticky)$/;
const BORDER_W = /^border(?:-([trblxy]))?(?:-(?:0|2|4|8|\[\d+px\]))?$/;
const BORDER_STYLE = /^border-(?:solid|dashed|dotted|double|none)$/;
const RADIUS = /^rounded(?:-([trbl]|tl|tr|bl|br|[se]|s[se]|e[se]))?(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/;
const SPACING = /^-?(p|m|gap|space)(?:-?([xytrblse]))?-/;
const BG: [RegExp, string][] = [
  [/^bg-(?:none|gradient-)/, 'bg-image'],
  [/^bg-(?:cover|contain|auto)$/, 'bg-size'],
  [/^bg-clip-/, 'bg-clip'],
  [/^bg-origin-/, 'bg-origin'],
  [/^bg-(?:repeat(?:-[a-z]+)?|no-repeat)$/, 'bg-repeat'],
  [/^bg-(?:fixed|local|scroll)$/, 'bg-attach'],
  [/^bg-(?:center|top|bottom|left|right|(?:left|right)-(?:top|bottom))$/, 'bg-position'],
];
const INSET = /^-?(inset(?:-[xy])?|top|right|bottom|left|start|end)-/;
const PLAIN: [RegExp, string][] = [
  [/^flex-(?:row|col)(?:-reverse)?$/, 'flex-dir'],
  [/^flex-(?:wrap|nowrap|wrap-reverse)$/, 'flex-wrap'],
  [/^flex-/, 'flex'],
  [/^(?:items|justify-items|justify-self|justify|self|content|cursor|opacity|z|leading|tracking|shadow|overflow(?:-[xy])?)-/, ''],
  [/^(?:w|h|min-w|max-w|min-h|max-h|size)-/, ''],
];

/** Group of one utility (variants already split off), `''` when it joins no group. Spacing keys carry their axis. */
function group(u: string): string {
  if (DISPLAY.test(u)) return 'display';
  if (POSITION.test(u)) return 'position';
  if (u.startsWith('text-')) {
    if (SIZE.test(u)) return 'text-size';
    if (/^text-(?:left|center|right|justify|start|end)$/.test(u)) return 'text-align';
    if (/^text-(?:wrap|nowrap|balance|pretty)$/.test(u)) return 'text-wrap';
    return /^text-(?:ellipsis|clip)$/.test(u) ? 'text-overflow' : 'text-color';
  }
  if (u.startsWith('font-')) return WEIGHT.test(u) ? 'font-weight' : 'font-family';
  if (u.startsWith('bg-')) return BG.find(([re]) => re.test(u))?.[1] ?? 'bg-color';
  const ins = INSET.exec(u);
  if (ins) return ins[1];
  let m: RegExpExecArray | null = BORDER_W.exec(u);
  if (m) return `border-w${m[1] ?? ''}`;
  if (BORDER_STYLE.test(u)) return 'border-style';
  m = /^border-([trblxy])-/.exec(u);
  if (u.startsWith('border-')) return `border-color${m?.[1] ?? ''}`;
  m = RADIUS.exec(u);
  if (m) return `rounded${m[1] ?? ''}`;
  m = SPACING.exec(u);
  if (m) return `${m[1]}${m[2] ?? ''}`;
  for (const [re, name] of PLAIN) {
    const hit = re.exec(u);
    if (hit) return name || hit[0];
  }
  return '';
}

/** Groups a later class also overrides: `p-*` beats `px-*`/`pt-*`, `px-*` beats `pl-*`/`pr-*`, a font size its line height. */
const AXES: Record<string, string[]> = { x: ['l', 'r', 's', 'e'], y: ['t', 'b'], '': ['x', 'y', 't', 'r', 'b', 'l', 's', 'e'] };
const CORNERS: Record<string, string[]> = { '': ['t', 'r', 'b', 'l', 's', 'e', 'tl', 'tr', 'bl', 'br', 'ss', 'se', 'es', 'ee'], t: ['tl', 'tr'], r: ['tr', 'br'], b: ['bl', 'br'], l: ['tl', 'bl'], s: ['ss', 'es'], e: ['se', 'ee'] };
const INSETS: Record<string, string[]> = { inset: ['inset-x', 'inset-y', 'top', 'right', 'bottom', 'left', 'start', 'end'], 'inset-x': ['left', 'right', 'start', 'end'], 'inset-y': ['top', 'bottom'] };
function covers(g: string): string[] {
  if (g === 'text-size') return ['leading-'];
  if (g === 'size-') return ['w-', 'h-'];
  if (INSETS[g]) return INSETS[g];
  let m = /^(rounded|border-w)([a-z]*)$/.exec(g);
  if (m) return ((m[1] === 'rounded' ? CORNERS : AXES)[m[2]] ?? []).map((a) => m![1] + a);
  m = /^(p|m|gap|space)([xytrblse]?)$/.exec(g);
  return m ? (AXES[m[2]] ?? []).map((a) => m![1] + a) : [];
}

/** `merge` per joined class list: every render of every cell re-merges the same few strings. */
const merged = new Map<string, string>();

/** tailwind-merge's rule over those groups: per variant stack (`sm:hover:`) + `!`, the last class of a group wins. */
function merge(classes: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = classes.length - 1; i >= 0; i--) {
    const c = classes[i];
    const at = c.lastIndexOf(':', c.lastIndexOf('[') < 0 ? c.length : c.indexOf('['));
    const variants = c.slice(0, at + 1).split(':').sort().join(':');
    const u = c.slice(at + 1);
    const imp = u.startsWith('!') ? '!' : '';
    const g = group(u.slice(imp.length));
    const key = g ? `${variants}${imp}${g}` : `=${c}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const o of covers(g)) seen.add(`${variants}${imp}${o}`);
    out.push(c);
  }
  return out.reverse().join(' ');
}

function isSignalLike(v: ClassValue): boolean {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    'value' in (v as Record<string, unknown>)
  );
}

function flatten(inputs: ClassValue[], out: string[]): void {
  for (let raw of inputs) {
    if (isSignalLike(raw)) {
      raw = (raw as { value: ClassValue }).value;
    }
    if (!raw) continue;

    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'bigint') {
      out.push(String(raw));
    } else if (Array.isArray(raw)) {
      flatten(raw, out);
    } else if (typeof raw === 'object') {
      for (const [key, value] of Object.entries(raw as Record<string, boolean>)) {
        if (value) out.push(key);
      }
    }
  }
}

/** clsx-style conditional classes, then `merge`: the last class of a group wins, so a call-site `className` beats a component base. */
export function cn(...inputs: ClassValue[]): string {
  const classes: string[] = [];
  flatten(inputs, classes);
  const key = classes.join(' ');
  let hit = merged.get(key);
  if (hit === undefined) {
    hit = merge(key.split(/\s+/).filter(Boolean));
    // A page has a few hundred distinct class lists; past the cap the cache restarts.
    if (merged.size >= 2048) merged.clear();
    merged.set(key, hit);
  }
  return hit;
}
