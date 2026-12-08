import type { JSX, Ref } from 'preact';
import { useRef } from 'preact/hooks';
import { cn } from '../lib/cn';
import { useContext } from 'preact/hooks';
import { InModal } from './toolbar';
import { Tooltip } from './FloatingPanel';
import { Icon } from './Icon';
import { Input, type InputProps } from './Input';

export interface SearchInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /**
   * `bare` is the modal-header form: no box, the modal's own header supplies
   * the chrome. `header` is the table/panel header form: borderless, full header height, a left
   * rule against the title/controls (pass as HeaderBar `search`). `boxed` is the standalone page form.
   */
  variant?: 'boxed' | 'bare' | 'header';
  onKeyDown?: (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** Modal headers stop propagation so a nested modal does not also see it. */
  stopPropagation?: boolean;
  ariaLabel?: string;
  className?: string;
  inputProps?: Partial<InputProps>;
}

/** The header search is a toolbar cell: the same h-8 box (and 44px touch floor, `.toolbar-btn`) as every header control, and the
 *  same text line. Phones keep one row: the field folds to its glyph and opens on focus or with a query. */
const HEADER_SEARCH =
  'flex items-center h-8 touch:min-h-[var(--ctl-m)] shrink-0 px-3 border-l border-border max-sm:w-10 max-sm:focus-within:w-40 max-sm:has-[input:not(:placeholder-shown)]:w-40 transition-[width]';

/**
 * THE search input: one magnifier, one clear affordance, one set of metrics. Modal headers
 * (`BaseModal` `headerType="input"`) and `Table` render this.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  variant = 'boxed',
  onKeyDown,
  inputRef,
  stopPropagation = false,
  ariaLabel,
  className,
  inputProps,
}: SearchInputProps) {
  const fallbackRef = useRef<HTMLInputElement>(null);
  const ref = (inputRef ?? fallbackRef) as Ref<HTMLInputElement>;

  // A modal header search has no clear cross: the modal's own close X sits beside it and the two read alike.
  const inModal = useContext(InModal);
  const clearable = !!value && !inModal;

  const handle = (e: Event) => {
    if (stopPropagation) e.stopPropagation();
    onChange((e.target as HTMLInputElement).value);
  };

  return (
    <div
      role={variant === 'header' ? 'search' : undefined}
      className={cn('relative flex items-center gap-2 min-w-0', variant === 'header' && HEADER_SEARCH, className)}
    >
      <Icon
        name="magnifying-glass"
        className={`w-4 h-4 text-fg-2 shrink-0 ${
          variant === 'boxed' ? 'absolute left-3 pointer-events-none z-raised' : ''
        }`}
      />
      <div className="relative flex flex-1 items-center min-w-0 self-stretch">
        <Input
          ref={ref}
          type="text"
          variant={variant === 'boxed' ? 'default' : 'bare'}
          // The header row is 12px (title, toolbar buttons, pickers): the field must match it.
          // Touch keeps the 16px lane (Input's `coarse:text-base`), so iOS never zooms on focus.
          size={variant === 'header' ? 'xs' : 'sm'}
          placeholder={placeholder}
          value={value}
          onChange={handle}
          onKeyDown={onKeyDown}
          aria-label={ariaLabel ?? placeholder}
          // `pr-7` only while the clear button exists: an always-reserved lane cut the
          // placeholder short and left an empty strip at the field's right edge.
          className={`w-full touch:min-h-11 ${clearable ? 'pr-7' : 'pr-2'} ${variant === 'boxed' ? 'pl-9' : ''} ${variant === 'header' ? 'leading-4' : ''}`}
          // Preact-flavoured intrinsic attrs (autocomplete, spellcheck) on a
          // compat-typed component: the DOM takes them, the two prop tables differ.
          {...(inputProps as InputProps)}
        />
        {clearable && (
          <Tooltip content="Clear" side="bottom">
            <button
              type="button"
              onClick={(e) => {
                if (stopPropagation) e.stopPropagation();
                onChange('');
                (ref as { current: HTMLInputElement | null }).current?.focus();
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2 p-1 touch:min-h-11 touch:min-w-11 touch:inline-flex touch:items-center touch:justify-center hover:bg-bg-3 rounded-sm text-fg-2 hover:text-fg-0 transition-colors"
              aria-label="Clear search"
            >
              <Icon name="x" className="w-3 h-3" />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
