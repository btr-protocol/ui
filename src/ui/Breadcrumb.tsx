// ScopeCrumbs: a drill path as chevron-separated segments. Ancestors are buttons (go up), the last
// segment is where you are. `muted` is an inherited scope: plain text, nothing to click.
import ChevronRight from 'lucide-preact/dist/esm/icons/chevron-right.js';
import type { Ref } from 'preact';
import { cn } from '../lib/cn';

export interface ScopeCrumb {
  label: string;
  /** Present on an ancestor: navigates up to it. */
  onClick?: () => void;
  ariaLabel?: string;
}

export interface ScopeCrumbsProps {
  items: readonly ScopeCrumb[];
  /** The nav's accessible name ("Flow attribution scope"). */
  label: string;
  /** Inherited scope: plain fg-3 text, no buttons. */
  muted?: boolean;
  /** Focus target after a drill: the last segment. */
  currentRef?: Ref<HTMLSpanElement>;
  className?: string;
}

const SEP = <ChevronRight size={12} aria-hidden="true" class="shrink-0 text-fg-3" />;

export function ScopeCrumbs({ items, label, muted, currentRef, className }: ScopeCrumbsProps) {
  if (items.length === 0) return null;
  const last = items.length - 1;
  return (
    <nav aria-label={label} className={cn('min-w-0', className)}>
      <ol className={cn('flex min-w-0 items-center gap-1', muted ? 'text-fg-3' : 'text-fg-1')}>
        {items.map((c, i) => {
          // Narrow: the middle segments fold into one "…" so the first and last stay readable.
          const middle = i > 0 && i < last;
          return (
            <li
              key={`${i}:${c.label}`}
              // The ellipsis is `order-1`: after the first segment (order 0), before the last (2).
              className={cn(
                'flex min-w-0 items-center gap-1',
                middle && 'max-sm:hidden',
                i === last && items.length > 2 && 'order-2',
              )}
            >
              {SEP}
              {i === last ? (
                <span
                  ref={currentRef}
                  tabIndex={currentRef ? -1 : undefined}
                  aria-current={muted ? undefined : 'location'}
                  className={cn('truncate focus:outline-none', !muted && 'font-medium text-fg-0')}
                >
                  {c.label}
                </span>
              ) : !muted && c.onClick ? (
                <button
                  type="button"
                  onClick={c.onClick}
                  aria-label={c.ariaLabel}
                  className="shrink-0 truncate underline decoration-dotted underline-offset-2 transition-colors hover:text-fg-0"
                >
                  {c.label}
                </button>
              ) : (
                <span className="shrink-0 truncate">{c.label}</span>
              )}
            </li>
          );
        })}
        {items.length > 2 && (
          <li aria-hidden="true" className="order-1 flex items-center gap-1 sm:hidden">
            {SEP}…
          </li>
        )}
      </ol>
    </nav>
  );
}
