import {
  PANEL_FIT,
  type Placement,
  type Position,
  getArrowStyles,
  placePanel,
} from '../lib/positioning';
import { cn } from '../lib/cn';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Portal } from './Portal';
import { useDismiss } from './useDismiss';

/** Width cap of any panel with no `maxWidth`: a reading line (`max-w-72`). */
export const READING_WIDTH = '18rem';

export interface FloatingPanelProps {
  content: ComponentChildren;
  /** A function receives the open state, for a trigger that reports `aria-expanded`. */
  children: ComponentChildren | ((open: boolean) => ComponentChildren);
  side?: Position;
  /** `hover`: mouse hover (tap toggles on touch). `click`: click toggles. `both`: hover, and a
   *  click on the trigger toggles too. */
  mode?: 'hover' | 'click' | 'both';
  /** Hover-open delay, ms. */
  delay?: number;
  asChild?: boolean;
  /** id on the portaled panel, so an `asChild` trigger can point aria-controls at it. */
  panelId?: string;
  /** The trigger is the caller's own control (a sortable header): it keeps Enter / Space, so the
   *  panel is entered with ArrowDown / F2 instead of stealing the activation. */
  ownsKeys?: boolean;
  arrow?: boolean;
  maxWidth?: string;
  /** Terse label look: `rounded-xs`, sized to its text up to the viewport clamp. */
  tooltipMode?: boolean;
  /** Panel carries links: stays hoverable past the trigger, clicks inside survive. */
  interactive?: boolean;
  /** Panel of full-bleed rows (a menu): no panel padding, rows span edge to edge and carry their own. */
  flush?: boolean;
  /** Touch: a press held `longPressMs` opens the panel (hover has no touch equivalent). A hold
   *  consumes its click, so the child control under the trigger does not also activate. */
  longPress?: boolean;
  longPressMs?: number;
  /** Classes on the trigger wrapper. */
  wrapClass?: string;
  /** Controlled open: when given, the panel shows exactly while this is true (RowTip-style callers
   *  own dismissal). Omit for the built-in hover / click / focus behaviour. */
  open?: boolean;
  /** Controlled anchor: placed against this rect instead of the trigger's. Pass a STABLE ref (memoised
   *  or kept in state): a new rect object each render re-subscribes the scroll and resize listeners. */
  anchor?: DOMRect;
}

/**
 * The one popover engine behind Tooltip, Popover and InfoTip: trigger wrapper, portaled panel,
 * viewport containment, hover bridge, outside-press / Escape / Back dismissal.
 */
export function FloatingPanel({
  content,
  children,
  side = 'top',
  mode = 'hover',
  delay = 0,
  asChild,
  panelId,
  ownsKeys = false,
  arrow = true,
  maxWidth = 'auto',
  tooltipMode = false,
  interactive = false,
  flush = false,
  longPress = false,
  longPressMs = 450,
  wrapClass,
  open,
  anchor,
}: FloatingPanelProps) {
  const [visible, setVisible] = useState(false);
  const shown = open ?? visible;
  // Controlled: the caller owns dismissal, so the internal `visible` drives no listener here.
  const controlled = open !== undefined;
  const [placed, setPlaced] = useState<Placement>({ left: 0, top: 0, side, arrow: 0 });
  const triggerRef = useRef<HTMLSpanElement>(null);
  // State, not a ref: the Portal mounts one render after `shown`, and placement must re-run then.
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const openTimer = useRef<number>();
  const hideTimer = useRef<number>();
  // Touch long-press: the hold opens the panel and its release must not click the control below.
  const pressTimer = useRef<number>();
  const longHeld = useRef(false);
  const hovers = mode !== 'click';
  // Keyboard path of an INTERACTIVE panel that holds something focusable (links, copy buttons): the
  // panel is portaled, so Tab can never reach it from the trigger. Enter / Space on the trigger
  // pins it and, on the key's RELEASE (so the key-up cannot activate what it lands on), moves focus
  // in; Escape closes it and hands focus back. A text-only panel keeps the plain toggle.
  //  pending: 'down' = key pressed, waiting for its release; 'up' = released, waiting for the panel.
  //  swallow: eats the click that Enter / Space would otherwise add on top of the handled key.
  //  kbIntent: Enter / Space went down on a CLOSED box, which takes the native click path
  //    untouched; the click that opens it then moves focus in if there is anything to focus.
  //  quiet: the hand-back focus must not re-open the box; held only across that one focus() call.
  //  owned: the box is pinned (clicked / keyboard-opened) or focus-opened: it owns Escape. A box
  //    that only a hover opened does not, and Escape goes through to whatever sits behind it.
  // The transient flags die with the gesture: trigger focusout, window blur, the next pointerdown
  // and unmount all clear them, so a keyup that never arrives cannot eat a later real click.
  const pending = useRef<'down' | 'up' | null>(null);
  const swallow = useRef(false);
  const kbIntent = useRef(false);
  const quiet = useRef(false);
  const owned = useRef(false);
  const disarmRef = useRef<(() => void) | null>(null);
  const disarm = () => disarmRef.current?.();
  const reset = () => {
    swallow.current = false;
    pending.current = null;
    kbIntent.current = false;
    disarm();
  };
  const arm = () => {
    if (disarmRef.current) return;
    const stop = () => reset();
    window.addEventListener('blur', stop);
    document.addEventListener('pointerdown', stop, true);
    disarmRef.current = () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('pointerdown', stop, true);
      disarmRef.current = null;
    };
  };
  useEffect(() => reset, []);

  const clearTimers = () => {
    clearTimeout(openTimer.current);
    clearTimeout(hideTimer.current);
    clearTimeout(pressTimer.current);
  };
  const scheduleHide = () => {
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setVisible(false), 250);
  };
  useEffect(() => clearTimers, []);

  // A tooltip dismisses on ANY press (it often opens another layer). Interactive panels are exempt
  // inside the panel: a press there starts a link click. NOT gated on `visible`: a click on the
  // trigger delivers pointerenter and pointerdown in one task, so an effect that subscribes once
  // the panel is open misses the very press it exists to catch.
  useEffect(() => {
    if (mode !== 'hover') return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (interactive && t?.closest('.floating-panel')) return;
      // A touch on the trigger belongs to `onClick` (toggle), not to this dismiss.
      if (e.pointerType !== 'mouse' && triggerRef.current?.contains(t)) return;
      setVisible(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [mode, interactive]);

  // The panel is portaled: it is inside for dismissal purposes, whichever instance owns it.
  const inBox = (t: Node) => !!triggerRef.current?.contains(t) || !!(t as Element).closest?.('.floating-panel');
  useDismiss(
    !controlled && visible && (mode !== 'hover' || interactive),
    () => setVisible(false),
    inBox,
  );

  // Escape belongs to the open box first. A `window` capture listener runs before every `document`
  // capture listener (the modal's `useDismiss` among them), so the box consumes the Escape it
  // handles and the modal behind it stays open; with no box open this never registers and Escape
  // reaches the modal as before. Only a box that owns Escape consumes it (pinned, keyboard-opened,
  // or with focus inside); a hover-opened, unfocused one lets it through, and its own dismiss
  // closes it along with the modal. Focus goes back to the trigger only if it was inside the box.
  useEffect(() => {
    if (!visible) owned.current = false;
    if (controlled || !visible || !(mode !== 'hover' || interactive)) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const at = document.activeElement;
      const inPanel = !!at && !!panel?.contains(at);
      if (!owned.current && !inPanel) return;
      e.stopImmediatePropagation();
      const inside = inPanel || (!!at && !!triggerRef.current?.contains(at));
      setVisible(false);
      if (inside) handBack();
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [visible, mode, interactive, panel, controlled]);

  // Measure the rendered panel, then flip/shift it against the trigger (never over it). Re-runs
  // when the content resizes (a lazy body) and when the page scrolls or resizes under it.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    if (!shown || !panel || !trigger) return;
    let raf = 0;
    const place = () => {
      const next = placePanel(
        anchor ?? trigger.getBoundingClientRect(),
        { w: panel.offsetWidth, h: Math.max(panel.offsetHeight, panel.scrollHeight) },
        side,
      );
      setPlaced((p) =>
        p.left === next.left &&
        p.top === next.top &&
        p.side === next.side &&
        p.maxHeight === next.maxHeight &&
        p.arrow === next.arrow
          ? p
          : next,
      );
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        place();
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    const stop = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
    if (typeof ResizeObserver === 'undefined') return stop;
    const ro = new ResizeObserver(place);
    ro.observe(panel);
    return () => {
      ro.disconnect();
      stop();
    };
  }, [shown, panel, side, anchor]);

  // `pointerType` is the only thing separating a hover from a TAP: touch synthesises pointerenter
  // and never a leave, so a tooltip opened that way stayed pinned with no gesture to dismiss it.
  // Touch-only: hold the trigger to open (a tap keeps its click on the child control). The
  // release click is swallowed in the capture phase, before the child's own handler runs.
  const onPressDown = (e: PointerEvent) => {
    if (!longPress || e.pointerType === 'mouse' || e.button !== 0) return;
    clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      longHeld.current = true;
      owned.current = true;
      clearTimers();
      setVisible(true);
    }, longPressMs);
  };
  const onPressUp = () => {
    clearTimeout(pressTimer.current);
    // Keep the flag across the click that follows this release, then drop it.
    if (longHeld.current) window.setTimeout(() => (longHeld.current = false), 400);
  };
  const onClickCapture = (e: MouseEvent) => {
    if (!longHeld.current) return;
    longHeld.current = false;
    e.stopPropagation();
  };

  const onEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimers();
    if (delay > 0) openTimer.current = window.setTimeout(() => setVisible(true), delay);
    else setVisible(true);
  };
  const onLeave = () => {
    clearTimeout(openTimer.current);
    clearTimeout(pressTimer.current);
    if (interactive)
      scheduleHide(); // bridge: the pointer can reach the panel and its links
    else setVisible(false);
  };
  // Keyboard focus opens like hover (pointer focus does not: that is the click path); Esc or
  // focus leaving the trigger closes.
  const onFocusIn = (e: FocusEvent) => {
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    let kb = false;
    try {
      kb = (e.target as Element).matches(':focus-visible');
    } catch {
      /* selector unsupported */
    }
    if (kb) {
      clearTimers();
      owned.current = true;
      setVisible(true);
    }
  };
  const onFocusOut = (e: FocusEvent) => {
    const to = e.relatedTarget as Element | null;
    if (to && inBox(to)) return;
    reset();
    setVisible(false);
  };
  const focusable = (el: HTMLElement) =>
    el.querySelector<HTMLElement>('button:not(:disabled),a[href],[tabindex="0"]');
  const handBack = () => {
    const el = triggerRef.current?.querySelector<HTMLElement>('button,[tabindex]');
    if (!el) return;
    quiet.current = true;
    el.focus(); // focusin fires synchronously, inside this call
    quiet.current = false;
  };
  const isKey = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && visible && !controlled) setVisible(false);
    if (!interactive || !content) return;
    // `ownsKeys` supplies the control: its Enter / Space activation belongs to it (a sortable
    // header sorts), so the panel is entered with ArrowDown / F2 instead. Escape (above) closes
    // it and focus stays on the trigger.
    if (ownsKeys && (e.key === 'ArrowDown' || e.key === 'F2')) {
      if (!visible) {
        e.preventDefault();
        e.stopPropagation();
        clearTimers();
        owned.current = true;
        pending.current = 'up';
        setVisible(true);
        return;
      }
      const found = panel && focusable(panel);
      if (!found) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimers();
      owned.current = true;
      found.focus();
      return;
    }
    if (ownsKeys && isKey(e)) return;
    if (!isKey(e)) return;
    // Closed: the pre-existing path, untouched (native click toggles it open). The click that
    // opens it moves focus in when the body has something to focus.
    if (!visible || !panel) {
      kbIntent.current = true;
      arm();
      return;
    }
    // Open and text-only: nothing to move into, so Enter / Space keep their click (the toggle).
    if (!focusable(panel)) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimers();
    owned.current = true;
    swallow.current = true;
    pending.current = 'down';
    arm();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (!interactive || !isKey(e)) return;
    // Enter / Space's own click (closed path) arrives inside this task: let it, then stop.
    if (kbIntent.current)
      setTimeout(() => {
        kbIntent.current = false;
        if (!pending.current) disarm();
      }, 0);
    if (!swallow.current) return;
    e.preventDefault();
    e.stopPropagation();
    // The click some browsers add after Space's release arrives in this task: eat it, then stop.
    setTimeout(() => {
      swallow.current = false;
      if (!pending.current) disarm();
    }, 0);
    if (pending.current !== 'down') return;
    const found = panel && focusable(panel);
    pending.current = panel ? null : 'up';
    found?.focus();
  };
  const onPanelFocusOut = (e: FocusEvent) => {
    const to = e.relatedTarget as Element | null;
    if (to && inBox(to)) return;
    setVisible(false);
  };
  useEffect(() => {
    if (!panel || !pending.current) return;
    const found = focusable(panel);
    // No focusable content: the box simply opened. Otherwise focus follows the key's release.
    if (!found || pending.current === 'up') {
      pending.current = null;
      found?.focus();
      if (!swallow.current && !kbIntent.current) disarm();
    }
  }, [panel]);
  const onClick = (e: MouseEvent) => {
    if (swallow.current) {
      e.stopPropagation();
      return;
    }
    if (mode === 'hover') {
      // Hover has no touch equivalent: a tap toggles (auto-hides after 3s). Taps on a live
      // control are left to that control.
      const type = (e as PointerEvent).pointerType;
      if (!type || type === 'mouse' || !content) return;
      if ((e.target as Element).closest('button:not(:disabled),a[href],input,select,[role=button]'))
        return;
      clearTimers();
      setVisible((v) => !v);
      hideTimer.current = window.setTimeout(() => setVisible(false), 3000);
      return;
    }
    // Often embedded in a clickable row: the trigger must not also activate the row below it.
    e.stopPropagation();
    clearTimers();
    owned.current = !visible;
    // A keyboard open of a closed box: focus follows into it once it is there.
    if (!visible && kbIntent.current && interactive) pending.current = 'up';
    if (!controlled) setVisible((v) => !v);
  };

  // Every panel wraps: a short one still sits on one line (shrink-to-fit), a long one wraps inside
  // the reading line (`READING_WIDTH`) or the viewport clamp. `maxWidth` overrides the cap.
  const panelClassName = cn(
    'floating-panel',
    flush && 'floating-flush',
    tooltipMode &&
      cn('rounded-xs font-medium', interactive ? 'pointer-events-auto' : 'pointer-events-none'),
    !tooltipMode && 'pointer-events-auto',
  );
  const width = maxWidth !== 'auto' ? maxWidth : READING_WIDTH;

  return (
    <span
      ref={triggerRef}
      // The anchor is the trigger's own box: a flex row would stretch a bare wrapper to the row's height and
      // measure the gap from its edge, not the glyph (`self-center`: content-sized, centred in the row).
      className={cn(asChild ? 'block w-full' : 'inline-block self-center', wrapClass)}
      onPointerEnter={hovers ? onEnter : undefined}
      onPointerLeave={hovers ? onLeave : undefined}
      // A pointer that vanishes (finger lifted, stylus away) fires cancel and no leave.
      onPointerCancel={hovers ? onLeave : undefined}
      onPointerDown={hovers ? onPressDown : undefined}
      onPointerUp={hovers ? onPressUp : undefined}
      onClickCapture={hovers ? onClickCapture : undefined}
      onClick={onClick}
      onFocusIn={hovers ? onFocusIn : undefined}
      onFocusOut={hovers ? onFocusOut : undefined}
      onKeyDown={hovers ? onKeyDown : undefined}
      onKeyUp={hovers ? onKeyUp : undefined}
    >
      {typeof children === 'function' ? children(shown) : children}
      {shown && content && (
        <Portal
          innerRef={setPanel}
          id={panelId}
          className={panelClassName}
          style={{
            left: placed.left,
            top: placed.top,
            maxHeight: placed.maxHeight,
            overflowY: placed.maxHeight ? 'auto' : undefined,
            // Never wider than the viewport less the pad, whatever the caller asked for.
            maxWidth: `min(${width}, ${PANEL_FIT})`,
          }}
        >
          {arrow && <div style={getArrowStyles(placed.side, true, placed.arrow)} />}
          <div
            onMouseEnter={interactive ? () => clearTimeout(hideTimer.current) : undefined}
            onMouseLeave={interactive ? scheduleHide : undefined}
            onFocusOut={interactive ? onPanelFocusOut : undefined}
          >
            {content}
          </div>
        </Portal>
      )}
    </span>
  );
}

/** Terse label on hover: sized to its text, up to the reading cap or `maxWidth`, and the viewport clamp. */
export function Tooltip({
  className,
  wrapClass,
  ...props
}: Omit<FloatingPanelProps, 'mode' | 'tooltipMode'> & {
  /** Lands on the trigger wrapper: what `ButtonGroup` clones onto a child, so a tooltipped button
   *  can sit in a group and still take its divider and end rounding. */
  className?: string;
}) {
  return <FloatingPanel tooltipMode wrapClass={cn(wrapClass, className)} {...props} />;
}

/** Rich panel: hover where the primary pointer hovers (desktop), click on touch-first devices. */
export function Popover(props: Omit<FloatingPanelProps, 'mode' | 'tooltipMode'>) {
  // No matchMedia (SSR, bare engines): undefined !== false, so hover, the desktop default.
  const touchFirst = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches === false;
  return <FloatingPanel mode={touchFirst ? 'click' : 'hover'} {...props} />;
}
