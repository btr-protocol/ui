import { type ComponentChildren, createContext, type JSX } from 'preact';
import { forwardRef } from 'preact/compat';
import { cn } from '../lib/cn';
import { Icon } from './Icon';

/** One toolbar cell (chart toolbar, depth toolbar, header buttons): h-8 (`.toolbar-btn` in the preset), text-xs, one line box. */
export const TOOLBAR_CELL = 'toolbar-btn gap-1 text-xs leading-4 whitespace-nowrap';

/** THE icon-only cell (export, expand): the `--ctl-m` square whatever its divider. Border-box, so the 1 px divider sits inside the square instead of widening it. */
export const TOOLBAR_ICON = 'w-[var(--ctl-m)] justify-center';

/** THE header title (chart, table, panel): the toolbar cell's size, so a title never outsizes its row. */
export const HEADER_TITLE = 'font-title text-xs font-semibold text-fg-0';

/** True inside a HeaderBar's control row: SelectModal, SegmentedControl, Button and InfoTip render as flush
 *  toolbar cells there instead of boxed buttons, so every header reads like the chart toolbar. */
export const InHeader = createContext(false);

/** True inside a modal (BaseModal): its header search has no clear cross, which the modal close X would be confused with. */
export const InModal = createContext(false);

type ToolbarItemProps = JSX.HTMLAttributes<HTMLElement> & {
  /** `div` when a Dropdown/Tooltip wrapper owns the click; `span` for a read-only label; `a` for a link. */
  as?: 'a' | 'button' | 'div' | 'span';
  href?: string;
  target?: string;
  rel?: string;
  active?: boolean;
  /** Right divider between items (off for the last trailing item). */
  divider?: boolean;
  disabled?: boolean;
};

/** THE toolbar cell primitive: the chart, depth, header and export/expand controls all render through it, so they share one size. */
export const ToolbarItem = forwardRef<HTMLButtonElement, ToolbarItemProps>(function ToolbarItem({ as = 'button', active, divider = true, className, ...rest }, ref) {
  const Tag = as as 'button';
  return (
    <Tag
      ref={ref}
      type={as === 'button' ? 'button' : undefined}
      className={cn(
        TOOLBAR_CELL,
        'disabled:cursor-not-allowed disabled:opacity-50',
        divider && 'border-r border-border',
        active && 'toolbar-btn-active',
        className as string,
      )}
      {...(rest as JSX.HTMLAttributes<HTMLButtonElement>)}
    />
  );
});

/** A read-only header/toolbar cell (age, row count, link): the TOOLBAR_CELL box without the hover. */
export function HeaderText({ className, title, children }: { className?: string; title?: string; children?: ComponentChildren }) {
  return <ToolbarItem as="span" title={title} divider={false} className={cn('cursor-default hover:!bg-transparent text-fg-3', className)}>{children}</ToolbarItem>;
}

/** THE header expand control (a HeaderBar `actions` cell, table and chart alike): an anchor when
 *  `href` is set (middle-click and Cmd-click keep working), else a toggle; `open` shows the close glyph. */
export function ExpandCell({ href, onClick, label, open }: { href?: string; onClick?: (e: MouseEvent) => void; label: string; open?: boolean }) {
  const icon = <Icon name={open ? 'x' : 'corners-out'} className="h-4 w-4" />;
  return href ? (
    <ToolbarItem as="a" href={href} target="_blank" rel="noopener noreferrer" aria-label={label} onClick={onClick} divider={false} className={TOOLBAR_ICON}>{icon}</ToolbarItem>
  ) : (
    <ToolbarItem aria-label={label} aria-expanded={open} onClick={onClick} divider={false} className={TOOLBAR_ICON}>{icon}</ToolbarItem>
  );
}
