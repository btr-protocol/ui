import { cn } from '../lib/cn';
import { type ComponentChildren, createContext } from 'preact';
import { useContext, useId } from 'preact/hooks';
import { FloatingPanel } from './FloatingPanel';
import { InHeader } from './toolbar';
import { Icon, type IconName } from './Icon';

/** Dotted underline is the affordance: this is a link. Always on; hover shifts color only. */
export const LINK =
  'underline decoration-dotted underline-offset-2 decoration-current transition-colors hover:text-fg-0';

/** Body copy inside a tooltip / info box: the panel itself is unstyled prose. */
export const TIP_BODY = 'whitespace-normal text-xs font-normal leading-snug text-fg-2';

/** Links inside tooltips / info boxes - same dotted rule, one fg rung up from the body. */
export const TOOLTIP_LINK = `text-fg-1 ${LINK}`;

/** True inside an InfoTip's panel: a glossary term there is plain text (the tip ends with its one link). */
export const InTip = createContext(false);

/**
 * THE infotip (the only `cursor-help` in the app). Trigger: `children` as a term label (dotted
 * underline, no glyph) or, without children, the ⓘ glyph. Panel, fixed order: `content` (the
 * definition), optional `context` (a live line), then `more` (the single "Learn more ->" link).
 * Hover/focus opens it, the panel bridges the gap so the pointer can reach the link, a click
 * toggles it. Outside press / Escape / Back close it.
 *
 * `asChild`: the caller supplies the interactive element (a sortable table header, which cannot
 * nest a button). The trigger is that element, so clicks belong to it; hover, keyboard focus and
 * a touch long-press open the tip and no click is pinned. `children` is a render prop receiving
 * the open state (for `aria-expanded`); the caller owns the accessible name.
 */
export function InfoTip({
  content,
  context,
  more,
  label,
  side = 'bottom',
  maxWidth = '280px',
  iconClassName = 'w-3 h-3',
  icon = 'info',
  hideIcon,
  asChild,
  children,
  className,
}: {
  content?: ComponentChildren;
  /** Second line: live context (the selected window, say). */
  context?: ComponentChildren;
  /** Last line: the one "Learn more" link. */
  more?: ComponentChildren;
  /** Accessible name. Say what it explains ("About paid spread"), not "info". */
  label: string;
  /** Term label: the trigger is this text with a dotted underline. With `asChild`, a render prop
   *  that receives the open state and the panel id (for `aria-controls` / `aria-describedby`). */
  children?: ComponentChildren | ((open: boolean, panelId: string) => ComponentChildren);
  side?: 'top' | 'bottom' | 'left' | 'right';
  maxWidth?: string;
  iconClassName?: string;
  /** Glyph in the ⓘ slot: a status (warning, closed) swaps the glyph, never the slot or size. */
  icon?: IconName;
  /** Glyph beside the label; defaults to on without children, off with them. */
  hideIcon?: boolean;
  /** The caller renders the trigger: use inside another control (a sortable header) where a
   *  button would nest. Hover/focus/long-press open it; every click belongs to the caller. */
  asChild?: boolean;
  /** Classes on the TRIGGER wrapper - responsive visibility, not styling. */
  className?: string;
}) {
  const inHeader = useContext(InHeader);
  const glyph = !(hideIcon ?? children != null);
  const panelId = useId();
  return (
    <FloatingPanel
      mode={asChild ? 'hover' : 'both'}
      panelId={panelId}
      ownsKeys={asChild}
      longPress={asChild}
      tooltipMode
      interactive
      arrow={false}
      delay={100}
      side={side}
      maxWidth={maxWidth}
      // The wrapper is the measured anchor: exactly the trigger, so the gap is POPOVER_GAP. The
      // enlarged hit area lives on the button's ::before (below), not on the wrapper's padding.
      // `self-center`: in a stretching flex row (HeaderBar meta) the wrapper would otherwise take the row's
      // height and the gap would be measured from the row edge. Only the ⓘ / term trigger; other tooltips keep their align.
      wrapClass={cn(inHeader || asChild ? 'inline-flex' : 'inline-flex align-middle', !asChild && 'self-center', className)}
      content={
        <InTip.Provider value={true}>
          <div className={TIP_BODY}>
            {content}
            {context != null && <span className="mt-1 block">{context}</span>}
            {more != null && <span className="mt-1 block">{more}</span>}
          </div>
        </InTip.Provider>
      }
    >
      {(open) =>
        asChild ? (
          (children as (open: boolean, panelId: string) => ComponentChildren)(open, panelId)
        ) : (
          <button
            type="button"
            // No `text-sm`: the trigger INHERITS its caller's type size.
            // The ::before is an 8px touch/hover pad around the glyph; the button box stays the anchor.
            className={cn(
              `relative inline-flex cursor-help items-center gap-1 text-inherit transition-colors hover:text-fg-1 before:absolute before:-inset-2 before:content-['']`,
              !glyph && LINK,
            )}
            aria-label={label}
            aria-expanded={open}
          >
            {children as ComponentChildren}
            {glyph && <Icon name={icon} className={iconClassName} />}
          </button>
        )
      }
    </FloatingPanel>
  );
}
