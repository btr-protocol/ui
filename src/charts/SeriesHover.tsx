/**
 * The link between a chart and the table beside it (one per grid row): which series the pointer, focus or a tap is
 * on, and which series the reader hid. A store of signals: hovering never re-renders a component. The chart reads it
 * in effects and repaints its canvas; the table's rows get `data-emph` / `data-dim` / `data-hidden` attributes written
 * imperatively (`useLinkedRows`). Only a component that reads `.value` in render (a toggle's `aria-pressed`, the
 * deprecated `useSeriesHover().active`) re-renders, and only on its own change.
 *
 * The hover TIME (the crosshair's bucket) is a separate signal per sync group (`useHoverTime`): a value cell reads it
 * (`HoverValue`) and is the only thing that re-renders per bucket.
 */
import { type ReadonlySignal, type Signal, computed, effect, signal } from '@preact/signals';
import { type ComponentChildren, type JSX, type RefObject, createContext } from 'preact';
import { useContext, useLayoutEffect, useMemo } from 'preact/hooks';
import { cn } from '../lib/cn';

export type SeriesHoverSource = 'plot' | 'legend' | 'row';
export type SeriesHoverChannel = 'pointer' | 'focus' | 'touch';
export interface SeriesSelection {
  key: string;
  seriesId?: string;
}
export interface SeriesHoverState extends SeriesSelection {
  source: SeriesHoverSource;
}
type Selections = Readonly<Record<SeriesHoverChannel, SeriesHoverState | null>>;

/** The attribute props a hoverable element takes (a table row, a legend entry, a bar segment). */
export type SeriesBindings = Pick<
  JSX.HTMLAttributes<HTMLElement>,
  'tabIndex' | 'onPointerEnter' | 'onPointerLeave' | 'onPointerUp' | 'onFocus' | 'onBlur'
>;

export interface SeriesLink {
  /** The series hovered now: pointer, else focus, else touch. Read with `.peek()` or in an effect; reading `.value` in render re-renders per hover. */
  readonly hover: ReadonlySignal<SeriesHoverState | null>;
  /** Hide keys the reader hid: a series' row key, else its id (the table row's key). A new Set per change. */
  readonly hidden: Signal<ReadonlySet<string>>;
  /** The hide keys the linked chart draws (it writes them): the default `drawn` of a solo. */
  drawn: ReadonlySet<string>;
  /** Sets or clears one channel. A late leave of one source never erases a newer hover of another. */
  set(sel: SeriesSelection | null, source: SeriesHoverSource, channel?: SeriesHoverChannel): void;
  /**
   * Hides or shows `key`. `solo`: show only `key` among `drawn` (default: the chart's `drawn`), every other drawn key
   * hidden; solo again shows all. With no other drawn key known, a solo only shows `key`.
   */
  toggle(key: string, solo?: boolean, drawn?: Iterable<string>): void;
  /** Shows every series. */
  showAll(): void;
  /** Pointer/focus/tap bindings of a hoverable element. */
  bindings(sel: SeriesSelection, source: SeriesHoverSource): SeriesBindings;
  /** A table row's props: the bindings plus `data-key` (what `useLinkedRows` marks). `focus: false` leaves the tab stop to a toggle inside the row. */
  rowProps(key: string, opts?: { focus?: boolean }): SeriesBindings & { 'data-key': string };
}

/** A popup a row's trigger opens (a popover panel, a menu, a dialog, a listbox): the pointer may move into it. */
const POPUP = '[role=dialog],[role=menu],[role=listbox]';

/**
 * Whether a pointer leave keeps the focus inside the row: keyboard focus (`:focus-visible`), a trigger whose popup is
 * open (`aria-expanded`), or the pointer moving into a popup. Where `:focus-visible` cannot be matched, keep the focus.
 */
function keepsFocus(focused: HTMLElement, to: Node | null): boolean {
  if (focused.getAttribute('aria-expanded') === 'true') return true;
  if (to instanceof Element && to.closest(POPUP)) return true;
  try {
    return focused.matches(':focus-visible');
  } catch {
    return true;
  }
}

const same = (a: SeriesHoverState | null, b: SeriesHoverState) => a?.key === b.key && a.seriesId === b.seriesId && a.source === b.source;

/** A new link: no hover, nothing hidden. */
export function createSeriesLink(): SeriesLink {
  const sel = signal<Selections>({ pointer: null, focus: null, touch: null });
  const hover = computed(() => sel.value.pointer ?? sel.value.focus ?? sel.value.touch);
  const hidden = signal<ReadonlySet<string>>(new Set());
  const set: SeriesLink['set'] = (next, source, channel = 'pointer') => {
    const prev = sel.peek();
    const current = prev[channel];
    if (!next) {
      if (current?.source === source) sel.value = { ...prev, [channel]: null };
      return;
    }
    const value = { ...next, source };
    if (channel === 'touch') sel.value = { pointer: null, focus: null, touch: same(current, value) ? null : value };
    else if (channel === 'focus') {
      if (!same(current, value) || prev.pointer) sel.value = { ...prev, pointer: null, focus: value };
    } else if (!same(current, value)) sel.value = { ...prev, [channel]: value };
  };
  const bindings: SeriesLink['bindings'] = (selection, source) => ({
    tabIndex: 0,
    onPointerEnter: (e) => {
      if (e.pointerType !== 'touch') set(selection, source);
    },
    onPointerLeave: (e) => {
      if (e.pointerType === 'touch') return;
      set(null, source);
      // A mouse click focuses a tab stop (the row, or a toggle in it): that focus is the pointer's, so it ends when the
      // pointer leaves the row. Keyboard focus (:focus-visible) stays, as does a popover trigger's while its panel is open
      // (the pointer went into it); a move between the row's own parts keeps it.
      const row = e.currentTarget.closest('[data-key]') ?? e.currentTarget;
      const focused = document.activeElement as HTMLElement | null;
      const to = e.relatedTarget as Node | null;
      if (focused && row.contains(focused) && !row.contains(to) && !keepsFocus(focused, to)) focused.blur();
    },
    onPointerUp: (e) => {
      if (e.pointerType === 'touch') set(selection, source, 'touch');
    },
    onFocus: () => set(selection, source, 'focus'),
    onBlur: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) set(null, source, 'focus');
    },
  });
  const link: SeriesLink = {
    hover,
    hidden,
    drawn: new Set(),
    set,
    toggle(key, solo = false, drawn) {
      const cur = hidden.peek();
      if (!solo) {
        const next = new Set(cur);
        if (!next.delete(key)) next.add(key);
        hidden.value = next;
        return;
      }
      const others = [...(drawn ?? link.drawn)].filter((k) => k !== key);
      if (others.length === 0) {
        if (cur.has(key)) hidden.value = new Set([...cur].filter((k) => k !== key));
        return;
      }
      const isSolo = !cur.has(key) && others.every((k) => cur.has(k));
      hidden.value = isSolo ? new Set() : new Set(others);
    },
    showAll() {
      if (hidden.peek().size) hidden.value = new Set();
    },
    bindings,
    rowProps(key, opts) {
      const b = bindings({ key }, 'row');
      if (opts?.focus === false) {
        const { tabIndex: _t, onFocus: _f, onBlur: _b, ...pointer } = b;
        return { ...pointer, 'data-key': key };
      }
      return { ...b, 'data-key': key };
    },
  };
  return link;
}

const Context = createContext<SeriesLink | null>(null);

/** One link per chart/table pair; it never crosses a grid row. */
export function SeriesHover({ children }: { children: ComponentChildren }) {
  const link = useMemo(createSeriesLink, []);
  return <Context.Provider value={link}>{children}</Context.Provider>;
}

/** The row's link, or a local one outside a `SeriesHover`. A stable object: using it never re-renders on hover. */
export function useSeriesLink(): SeriesLink {
  const linked = useContext(Context);
  const local = useMemo(() => (linked ? null : createSeriesLink()), [linked]);
  return linked ?? local!;
}

/**
 * @deprecated Use `useSeriesLink` plus `useLinkedRows`. The old React shape: reading `active` subscribes the caller,
 * so it re-renders on every hover change (only that component; the chart no longer does).
 */
export function useSeriesHover() {
  const link = useSeriesLink();
  return {
    get active() {
      return link.hover.value;
    },
    setActive: link.set,
    bindings: link.bindings,
  };
}

/**
 * Marks the rows inside `root` from the link, imperatively. Every `[data-key]` element: `data-emph` on the hovered key,
 * `data-dim` on the others while the hover names a key present here (a hover of a key this table lacks dims nothing),
 * `data-hidden` on hidden keys. Writes only on a change, O(rows); re-applied after every render of the caller, so a
 * re-sort or a row remount keeps the marks. `keyOf` maps an element to its key (default: `data-key`).
 */
export function useLinkedRows(root: RefObject<HTMLElement | null>, given?: SeriesLink, keyOf: (el: HTMLElement) => string | undefined = (el) => el.dataset.key) {
  const own = useSeriesLink();
  const link = given ?? own;
  const apply = () => {
    const el = root.current;
    if (el) markRows(el, link.hover.peek(), link.hidden.peek(), keyOf);
  };
  useLayoutEffect(() => effect(() => {
    void link.hover.value;
    void link.hidden.value;
    apply();
  }), [link]);
  useLayoutEffect(apply);
}

/** Writes the link marks onto the `[data-key]` elements under `root`; an attribute is set only when it changes. */
export function markRows(root: ParentNode, hover: SeriesHoverState | null, hidden: ReadonlySet<string>, keyOf: (el: HTMLElement) => string | undefined = (el) => el.dataset.key): void {
  const rows = [...root.querySelectorAll<HTMLElement>('[data-key]')];
  const on = hover != null && rows.some((r) => keyOf(r) === hover.key);
  for (const r of rows) {
    const k = keyOf(r);
    markAttr(r, 'data-emph', on && k === hover!.key);
    markAttr(r, 'data-dim', on && k !== hover!.key);
    markAttr(r, 'data-hidden', k != null && hidden.has(k));
  }
}

/** Sets or removes a boolean attribute, touching the DOM only on a change. */
export function markAttr(el: Element, name: string, on: boolean): void {
  if (el.hasAttribute(name) === on) return;
  if (on) el.setAttribute(name, '');
  else el.removeAttribute(name);
}

export interface SeriesToggleProps {
  /** The row key (a series' `rowKey`, else its id) this button hides and shows. */
  seriesKey: string;
  /** What the series is called, for the accessible name ("WBTC: hide on chart"). */
  label: string;
  /** Every key the chart draws: Alt-click (or Alt+Enter/Space) shows only this one among them. Default: the link's `drawn`. */
  drawn?: Iterable<string>;
  link?: SeriesLink;
  className?: string;
  children: ComponentChildren;
}

/**
 * The handlers of a hide/show `<button>`: click (or plain Enter/Space, which arrive as its click) toggles `key`;
 * Alt-click shows only it among `drawn`. Alt+Enter/Alt+Space solo in the keydown, whose preventDefault suppresses the
 * button's own click (Firefox fires none for a modified key, so the click path alone would miss it); a held key's
 * repeats are prevented too but toggle nothing. Neither event reaches the row beneath.
 */
export function toggleHandlers(link: SeriesLink, key: string, drawn?: Iterable<string>): Pick<JSX.HTMLAttributes<HTMLElement>, 'onClick' | 'onKeyDown'> {
  return {
    onClick: (e) => {
      e.stopPropagation();
      link.toggle(key, e.altKey, drawn);
    },
    onKeyDown: (e) => {
      if (!e.altKey || (e.key !== 'Enter' && e.key !== ' ' && e.code !== 'Space')) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return; // a held key must not flip solo/all at the repeat rate
      link.toggle(key, true, drawn);
    },
  };
}

/**
 * The hide/show control of a linked row's first cell: a real button (Enter/Space toggle; Alt shows only this series),
 * `aria-pressed` = shown on the chart. Focus emphasises the series like a hover. Its click never reaches the row.
 */
export function SeriesToggle({ seriesKey, label, drawn, link: given, className, children }: SeriesToggleProps) {
  const own = useSeriesLink();
  const link = given ?? own;
  const hidden = link.hidden.value.has(seriesKey);
  const b = link.bindings({ key: seriesKey }, 'row');
  return (
    <button
      type="button"
      aria-pressed={!hidden}
      aria-label={`${label}: ${hidden ? 'show' : 'hide'} on chart`}
      title={hidden ? 'Show on chart (Alt: only this)' : 'Hide on chart (Alt: only this)'}
      data-series-toggle=""
      className={cn('inline-flex max-w-full items-center gap-1 rounded-sm text-left focus-visible:outline focus-visible:outline-ring', hidden && 'line-through', className)}
      onFocus={b.onFocus}
      onBlur={b.onBlur}
      onPointerUp={(e) => e.stopPropagation()}
      {...toggleHandlers(link, seriesKey, drawn)}
    >
      {children}
    </button>
  );
}

/** The hover time (ms; null: off the plots) of each sync group. */
const times = new Map<string, Signal<number | null>>();

/** The hover-time signal of sync group `syncId`: every chart of the group writes it once per frame from the plot under the pointer. */
export function hoverTimeSignal(syncId: string): Signal<number | null> {
  let s = times.get(syncId);
  if (!s) times.set(syncId, (s = signal<number | null>(null)));
  return s;
}

/** The hover-time signal of `syncId`. Holding it re-renders nothing; read `.value` in a small component (`HoverValue`). */
export function useHoverTime(syncId: string): ReadonlySignal<number | null> {
  return hoverTimeSignal(syncId);
}

/**
 * A cell that follows the crosshair: `render(t)` with the hovered bucket (ms) or null at rest. Only this cell
 * re-renders per hovered bucket, never the table or the tab around it.
 */
export function HoverValue({ syncId, render }: { syncId: string; render: (t: number | null) => ComponentChildren }) {
  return <>{render(hoverTimeSignal(syncId).value)}</>;
}

/** The marked-row look, for callers that still class rows themselves. */
export const SERIES_HIGHLIGHT = 'bg-bg-3 hover:bg-bg-3 text-fg-0';
