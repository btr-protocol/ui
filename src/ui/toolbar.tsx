import { type ComponentChildren, createContext } from 'preact';
import { cn } from '../lib/cn';
import { Icon } from './Icon';

/** One toolbar cell (chart toolbar, depth toolbar, table/panel header): h-8, text-xs, no inner box. */
export const TOOLBAR_CELL = 'toolbar-btn gap-1 text-xs whitespace-nowrap';

/** THE header title (chart, table, panel): the toolbar cell's size, so a title never outsizes its row. */
export const HEADER_TITLE = 'font-title text-xs font-semibold text-fg-0';

/** True inside a HeaderBar's control row: SelectModal, SegmentedControl and InfoTip render as flush
 *  toolbar cells there instead of boxed buttons, so every header reads like the chart toolbar. */
export const InHeader = createContext(false);

/** A read-only header/toolbar cell (age, row count, link): the TOOLBAR_CELL box without the hover. */
export function HeaderText({ className, title, children }: { className?: string; title?: string; children?: ComponentChildren }) {
  return <span title={title} className={cn(TOOLBAR_CELL, 'cursor-default hover:!bg-transparent text-fg-3', className)}>{children}</span>;
}

/** THE header expand control (a HeaderBar `actions` cell, table and chart alike): an anchor when
 *  `href` is set (middle-click and Cmd-click keep working), else a toggle; `open` shows the close glyph. */
export function ExpandCell({ href, onClick, label, open }: { href?: string; onClick?: (e: MouseEvent) => void; label: string; open?: boolean }) {
  const cls = 'flex min-h-8 min-w-8 items-center justify-center text-fg-2 transition-colors hover:bg-bg-2 hover:text-fg-0';
  const icon = <Icon name={open ? 'x' : 'corners-out'} className="h-4 w-4" />;
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} onClick={onClick} className={cls}>{icon}</a>
  ) : (
    <button type="button" aria-label={label} aria-expanded={open} onClick={onClick} className={cls}>{icon}</button>
  );
}
