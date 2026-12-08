import { DROPDOWN_ITEM_SIZES, SIZE_CHECK, type Size } from '../lib/design';
import type { DropdownItem, SelectionItem } from '../lib/uiTypes';
import { BaseModal, MODAL_PADDING, type ModalSize } from './BaseModal';
import { Button } from './Button';
import { PageState } from './Feedback';
import { KeyboardShortcutGroup } from './KeyboardShortcut';
import { MaskIcon } from './MaskIcon';
import { SELECTION_LABELS, type SelectionGroup, type SelectionLabels, type SelectionSortColumn, useSelectionView } from './selectionView';
import type { SortDir } from './Table';
import { addNotification } from '../lib/notifications';
import { cn } from '../lib/cn';
import { isStringIcon, isSvgPath, renderIcon } from '../lib/iconHelpers';
import { PANEL_FIT, POPOVER_GAP, VIEWPORT_PAD, clampSpan } from '../lib/positioning';
import { type ComponentChildren, Fragment } from 'preact';
import { createPortal, forwardRef } from 'preact/compat';
import type { HTMLAttributes, Ref } from 'preact/compat';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Tooltip } from './FloatingPanel';
import { SelectedCheck } from './SelectedCheck';
import { Icon } from './Icon';
import { fieldSizing, inputVariants } from './Input';
import { FormRow } from './Primitives';
import { useDismiss } from './useDismiss';
import { safeHref } from '../lib/safeHref';
import { usePhone } from '../lib/useMedia';
import { useOpen } from '../lib/modalRoute';
import { ToolbarItem } from './toolbar';

export type { DropdownItem, SelectionItem } from '../lib/uiTypes';
export type { SelectionGroup, SelectionLabels, SelectionSortColumn } from './selectionView';

/** The two Input variants a picker can wear: prose (`default`) or hex/id (`address`, mono). */
export type SelectVariant = 'default' | 'address';

export interface SelectProps extends Omit<HTMLAttributes<HTMLSelectElement>, 'size'> {
  variant?: SelectVariant;
  size?: Size;
  ref?: Ref<HTMLSelectElement>;
  value?: string | number;
  disabled?: boolean;
}

/**
 * A native `<select>` wearing `Input`'s chrome - same variants, same size scale, same border,
 * focus and `aria-invalid` treatment, because it renders literally the same class table.
 *
 * Native on purpose: no `appearance-none`, no custom popup, no keydown handler, so the platform
 * keeps the caret, typeahead, Home/End, Escape-cancels and the mobile picker for free. When a
 * menu needs icons, checks, multi-select or a portal, that is `Dropdown`, not this.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, variant = 'default', size = 'default', children, ...props }, ref) => (
    <select
      className={inputVariants({
        variant,
        className: cn(
          fieldSizing(variant, size),
          'cursor-pointer',
          typeof className === 'string' ? className : undefined,
        ),
      })}
      ref={ref}
      {...props}
    >
      {children}
    </select>
  ),
);

interface DropdownProps<T = string> {
  items: DropdownItem<T>[];
  value: T | T[];
  onChange: (value: T | T[]) => void;
  mode?: 'single' | 'multi';
  /** Custom trigger markup: inside the toolbar cell, or in place of the form Button. */
  trigger?: ComponentChildren;
  /** Label shown in the default trigger when nothing is picked. */
  placeholder?: string;
  /** `toolbar`: the TOOLBAR_CELL, the same cell as the chart and header tools, lit while open.
   *  `form`: a secondary Button with a caret. */
  variant?: 'toolbar' | 'form';
  /** Size of the form Button. A toolbar cell is one size everywhere (TOOLBAR_CELL), so it ignores this. */
  size?: Size;
  /** Direction to open */
  side?: 'top' | 'bottom' | 'auto';
  /** Leading icon on the form trigger, forwarded to `Button.leftIcon`. */
  leftIcon?: ComponentChildren;
  /** Additional className for the trigger */
  className?: string;
  /** Controlled open state */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Footer content (e.g., "Clear all" button) */
  footer?: ComponentChildren;
  /** The accessible name of the trigger AND the phone sheet's title. The trigger otherwise announces
   *  only its current value ("7d"), which does not say of what. */
  label: string;
  /** Glossary ⓘ shown in the phone sheet's header (an InfoTip term). */
  info?: ComponentChildren;
  /** The phone sheet is a history entry (`?modal=<routeKey>`): Back closes it. Desktop stays a floating list. */
  routeKey?: string;
  /** Control rendered INSIDE the default trigger between the label and the caret - an InfoTip
   *  ⓘ explaining the current value, say. It must stop its own pointer events (InfoTip does)
   *  so touching it does not toggle the menu, and it must stay visible: the label truncates,
   *  the adornment does not. */
  adornment?: ComponentChildren;
}

/** Only one toolbar/menu dropdown open at a time - opening another closes the previous. */
const dropdownClosers = new Map<string, () => void>();
let activeDropdownId: string | null = null;

function claimExclusiveOpen(id: string, close: () => void) {
  dropdownClosers.set(id, close);
  if (activeDropdownId && activeDropdownId !== id) {
    dropdownClosers.get(activeDropdownId)?.();
  }
  activeDropdownId = id;
}

function releaseExclusiveOpen(id: string) {
  if (activeDropdownId === id) activeDropdownId = null;
  dropdownClosers.delete(id);
}

/** THE dropdown select. Desktop: a floating list sized to its content (at least its trigger's width).
 *  Phones (<640px): the same rows in a bottom sheet, titled `label`, with `info` in its header. */
export function Dropdown<T = string>({
  items,
  value,
  onChange,
  mode = 'single',
  trigger,
  placeholder = 'Select...',
  variant = 'form',
  size = 'default',
  side = 'auto',
  leftIcon,
  className,
  open: controlledOpen,
  onOpenChange,
  footer,
  label,
  info,
  routeKey,
  adornment,
}: DropdownProps<T>) {
  // Phones: the menu is a bottom sheet (owner rule: modal selects, no floating dropdowns). Same rows.
  const sheet = usePhone();
  // Uncontrolled open state. A sheet with a routeKey lives in the history, so Back closes it.
  const [internalOpen, setInternalOpen] = useOpen(sheet ? routeKey : undefined);
  const [position, setPosition] = useState<{ top: number; left: number; width: number; openUp: boolean } | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const triggerRef = useRef<HTMLButtonElement & HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dropdownId = useId();

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setOpen = (open: boolean) => {
    if (!open) {
      setHighlightedIndex(-1);
      setPosition(null);
      releaseExclusiveOpen(dropdownId);
    }
    if (isControlled) {
      onOpenChange?.(open);
    } else {
      setInternalOpen(open);
    }
  };
  const setOpenRef = useRef(setOpen);
  setOpenRef.current = setOpen;
  // Outside press / Escape / Back. Escape also hands focus back to the trigger and is not passed
  // on, so a chart or drawing surface below cannot act on the same key.
  // The sheet brings its own Escape, Back and scrim dismissal.
  useDismiss(
    isOpen && !sheet,
    (e) => {
      const esc = e?.type === 'keydown';
      if (esc) {
        e?.preventDefault();
        e?.stopPropagation();
      }
      setOpen(false);
      if (esc) triggerRef.current?.focus?.();
    },
    (t) => !!triggerRef.current?.contains(t) || !!panelRef.current?.contains(t),
  );

  const selectedArray = Array.isArray(value) ? value : [value];
  const isSelected = (v: T) => selectedArray.includes(v);

  const getDisplayLabel = () => {
    if (mode === 'multi') {
      const count = selectedArray.length;
      return count === 0 ? placeholder : `${count} selected`;
    }
    const selected = items.find((i) => i.value === value);
    return selected?.label || placeholder;
  };

  // Claim/release exclusive open + compute position when opening
  useEffect(() => {
    if (!isOpen) {
      releaseExclusiveOpen(dropdownId);
      return;
    }

    claimExclusiveOpen(dropdownId, () => setOpenRef.current(false));

    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof triggerEl.getBoundingClientRect !== 'function') return;

    const rect = triggerEl.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    let openUp = side === 'top';
    if (side === 'auto') {
      openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    }

    setPosition({
      top: openUp ? rect.top : rect.bottom + POPOVER_GAP,
      left: clampSpan(rect.left, rect.width, window.innerWidth),
      width: rect.width,
      openUp,
    });

    return () => releaseExclusiveOpen(dropdownId);
  }, [isOpen, side, dropdownId]);

  // The panel is as wide as its content, so its width is known only once it is laid out: pull it
  // back inside the viewport after that (never past the left pad).
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!position || !panel) return;
    const over = position.left + panel.offsetWidth - (window.innerWidth - VIEWPORT_PAD);
    if (over > 0) {
      const left = Math.max(VIEWPORT_PAD, position.left - over);
      if (left !== position.left) setPosition({ ...position, left });
    }
  }, [position]);

  // Arrow/Enter navigation while open.
  useEffect(() => {
    if (!isOpen) return;

    const selectableItems = items.filter((item) => !item.disabled);

    const handleKeyboard = (e: KeyboardEvent) => {
      // Capture on document: while any dropdown is open it would otherwise swallow arrows and
      // Enter from every text field in the app (the caret stops moving), so editable targets pass.
      const target = e.target as HTMLElement | null;
      const editable =
        !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (editable) return;

      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault();
          e.stopPropagation();
          setHighlightedIndex((prev) => {
            const next = prev + 1;
            return next >= selectableItems.length ? selectableItems.length - 1 : next;
          });
          break;
        }
        case 'ArrowUp': {
          e.preventDefault();
          e.stopPropagation();
          setHighlightedIndex((prev) => {
            const next = prev - 1;
            return next < 0 ? 0 : next;
          });
          break;
        }
        case 'Enter': {
          e.preventDefault();
          e.stopPropagation();
          if (highlightedIndex >= 0 && highlightedIndex < selectableItems.length) {
            handleSelect(selectableItems[highlightedIndex].value, false);
          }
          break;
        }
      }
    };

    document.addEventListener('keydown', handleKeyboard, true);
    return () => document.removeEventListener('keydown', handleKeyboard, true);
  }, [isOpen, highlightedIndex, items]);

  const handleSelect = (itemValue: T, disabled?: boolean) => {
    if (disabled) return;
    if (mode === 'single') {
      onChange(itemValue);
      setOpen(false);
    } else {
      const newValue = isSelected(itemValue)
        ? selectedArray.filter((v) => v !== itemValue)
        : [...selectedArray, itemValue];
      onChange(newValue as T[]);
    }
  };

  const toggleOpen = () => {
    if (isOpen) {
      setOpen(false);
    } else {
      claimExclusiveOpen(dropdownId, () => setOpenRef.current(false));
      setOpen(true);
    }
  };

  const shownLabel = getDisplayLabel();
  const itemSizeClasses = DROPDOWN_ITEM_SIZES[size] || DROPDOWN_ITEM_SIZES.default;
  const toggleProps = {
    onClick: toggleOpen,
    'aria-haspopup': 'listbox' as const,
    'aria-expanded': isOpen,
    'aria-label': label,
  };

  const triggerElement =
    variant === 'toolbar' ? (
      <Tooltip content={label} side="bottom">
        <ToolbarItem ref={triggerRef} as="button" active={isOpen} className={className} {...toggleProps}>
          {trigger ?? shownLabel}
          {adornment}
        </ToolbarItem>
      </Tooltip>
    ) : !trigger ? (
      <Button
        ref={triggerRef}
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={label}
        size={size}
        variant="secondary"
        leftIcon={leftIcon}
        className={cn('justify-between text-left', className)}
        rightIcon={
          <Icon
            name="caret-down"
            className={cn(SIZE_CHECK[size], 'transition-transform', isOpen && 'rotate-180')}
          />
        }
      >
        <span className="flex min-w-0 flex-1 items-center gap-1 text-left">
          <span className="truncate">{shownLabel}</span>
          {adornment && <span className="shrink-0 inline-flex items-center">{adornment}</span>}
        </span>
      </Button>
    ) : (
      // Custom triggers are arbitrary markup, so the wrapper carries the button semantics itself:
      // without tabIndex/role/keys none of them can be opened from the keyboard.
      // Not a <button>: several triggers nest <div>s, which is invalid phrasing content.
      <div
        ref={triggerRef}
        {...toggleProps}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ' || (!isOpen && e.key === 'ArrowDown')) {
            e.preventDefault();
            toggleOpen();
          }
        }}
        role="button"
        tabIndex={0}
        className={cn('tap-target cursor-pointer', className)}
      >
        {trigger}
      </div>
    );

  const selectable = items.filter((i) => !i.disabled);
  const panelContent = (
    <>
      <div className={cn(!sheet && 'max-h-64 overflow-y-auto')}>
        {items.map((item, idx) => {
          const selectableIdx = selectable.findIndex((i) => i.value === item.value);
          const isHighlighted = selectableIdx === highlightedIndex && !item.disabled;
          const selected = isSelected(item.value);
          const disabled = item.disabled || false;

          // An item that navigates is a link, so it keeps middle-click, cmd-click and
          // "copy link address", and is announced as a link rather than a button.
          const Tag = (item.href ? 'a' : 'button') as 'a' | 'button';
          // Full-row hit target: an inset control covers the chrome; `trailing` (ⓘ) sits above
          // it with its own pointer events so nested buttons stay valid.
          const row = (
            <div
              className={cn(
                'relative w-full flex items-center gap-1 font-title font-medium transition-colors',
                sheet ? cn('min-h-12 text-sm', MODAL_PADDING) : itemSizeClasses.item,
                !disabled && 'hover:bg-bg-2',
                isHighlighted && !disabled && 'bg-bg-3',
                selected && !disabled && 'bg-bg-primary',
                disabled && 'opacity-50 cursor-not-allowed',
              )}
              onMouseEnter={() => {
                if (!disabled) setHighlightedIndex(selectableIdx);
              }}
            >
              <Tag
                {...(item.href
                  ? { href: safeHref(item.href), target: '_blank', rel: 'noopener noreferrer' }
                  : { type: 'button', disabled })}
                aria-label={item.label}
                onClick={(e: MouseEvent) => {
                  if (item.href) {
                    setOpen(false);
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  handleSelect(item.value, disabled);
                }}
                className={cn(
                  'absolute inset-0 z-base',
                  disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                  item.href && 'no-underline',
                )}
              />
              <div className="relative z-raised flex min-w-0 flex-1 items-center gap-1.5 pointer-events-none">
                {!!item.icon && (
                  <span
                    className={cn('shrink-0', selected && !disabled ? 'text-primary' : 'text-fg-2')}
                  >
                    {renderIcon(item.icon, itemSizeClasses.icon)}
                  </span>
                )}
                <span className={cn('truncate', selected && !disabled && 'text-primary font-medium')}>
                  {item.label}
                </span>
                {item.caption && <span className="min-w-0 truncate font-normal text-fg-2">{item.caption}</span>}
                {item.detail != null && <span className="ml-auto shrink-0 pl-3 font-normal tabular-nums text-fg-2">{item.detail}</span>}
                {item.trailing ? (
                  <div
                    // Same active color as the label: the trailing ⓘ is part of the row's
                    // statement, so it must not read dimmer than the text it annotates.
                    className={cn(
                      'shrink-0 inline-flex items-center pointer-events-auto',
                      selected && !disabled && 'text-primary',
                    )}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    {item.trailing}
                  </div>
                ) : null}
              </div>
              {mode === 'multi' && selected && !disabled && (
                <SelectedCheck className="relative z-raised" />
              )}
            </div>
          );

          const heading =
            item.group !== undefined && item.group !== items[idx - 1]?.group ? (
              <div className="px-3 pt-2 pb-1 text-xs font-medium text-fg-3">{item.group}</div>
            ) : null;
          const body = (
            <div className="w-full">
              {row}
              {item.note && <div className="px-3 pb-2 text-xs font-normal text-fg-2">{item.note}</div>}
            </div>
          );
          return (
            <Fragment key={String(item.value)}>
              {heading}
              {item.tooltip ? (
                <Tooltip content={item.tooltip} side="left" asChild>
                  {body}
                </Tooltip>
              ) : (
                body
              )}
            </Fragment>
          );
        })}
        {items.length === 0 && (
          <div className={cn('text-center text-fg-2', itemSizeClasses.item)}>No options</div>
        )}
      </div>

      {footer && (
        <>
          <div className="border-t border-border" />
          {footer}
        </>
      )}
    </>
  );

  const panel = sheet ? (
    <BaseModal isOpen={isOpen} onClose={() => setOpen(false)} title={label} info={info} size="sm">
      <div ref={panelRef} data-dropdown-id={dropdownId} className="font-title">
        {panelContent}
      </div>
    </BaseModal>
  ) : isOpen && position
      ? createPortal(
          <div
            ref={panelRef}
            data-dropdown-id={dropdownId}
            className="fixed z-dropdown bg-bg-1 border border-border rounded-sm shadow-lg overflow-hidden pointer-events-auto font-title outline-none"
            tabIndex={-1}
            style={{
              top: position.openUp ? 'auto' : `${position.top}px`,
              bottom: position.openUp
                ? `${window.innerHeight - position.top + POPOVER_GAP}px`
                : 'auto',
              left: `${position.left}px`,
              minWidth: `${position.width}px`,
              // A menu sizes to its items: a footer caption must wrap, never widen the panel.
              maxWidth: `min(22rem, ${PANEL_FIT})`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {panelContent}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {triggerElement}
      {panel}
    </>
  );
}

/** A quick pick above the list (multi): toggles its ids in the pending selection. */
export interface SelectionPreset {
  id: string;
  label: string;
  ids: readonly string[];
}

interface SelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Glossary info button at the header's right (an InfoTip term, no label text). */
  info?: ComponentChildren;
  /** Search placeholder; default `<title>…`. */
  searchPlaceholder?: string;
  items: SelectionItem[];
  selectedIds: string[];
  onSelect: (id: string | string[]) => void;
  minSelect?: number;
  maxSelect?: number;
  filterFn?: (item: SelectionItem, search: string) => boolean;
  headerRight?: ComponentChildren;
  /** Content between the search bar and the list: static column labels, or a whole identity row
   *  (the wallet account modal puts its address + actions here). Sits above the sort header, and
   *  above the scroller with it - the scrollbar belongs to the rows alone. */
  listHeader?: ComponentChildren;
  /**
   * Sortable headers (reuses table `SortHeader` + `compareSorted`). Prepends the primary column.
   * Values from `item.data[key]` (number | string | null); primary sorts by `item.label`.
   */
  sortColumns?: SelectionSortColumn[];
  /** Label of the prepended primary (label) column. Its sort key is always `asset`. */
  primaryColumnLabel?: string;
  /** Re-applied each time the modal opens. */
  initialSort?: { key: string; dir: Exclude<SortDir, null> };
  emptyMessage?: string;
  onResetFilters?: () => void;
  hasActiveFilters?: boolean;
  size?: ModalSize;
  /** false = a titled modal without the search box (short fixed lists: swatches). Default true. */
  searchable?: boolean;
  multiSelect?: boolean;
  applyLabel?: string;
  labels?: Partial<SelectionLabels>;
  /** Sections, in order: rows list under their `group`; a section without rows still shows its heading + `note`
   *  (a chain the protocol is not deployed on). Multi: the heading toggles its enabled rows. */
  groups?: readonly SelectionGroup[];
  /** Multi: quick picks above the list ("Whole DEX", a pool, an asset); pressed = every id of it picked. */
  presets?: readonly SelectionPreset[];
}

/** A list of this many options or fewer opens focused on the picked row, not the search field (no phone keyboard). The header is the search field either way, placeholder = picker name ("Timeframe…"); `searchable={false}` shows a title row instead. */
export const SEARCH_HIDDEN_UP_TO = 6;

export function SelectionModal({
  isOpen,
  onClose,
  title,
  info,
  searchPlaceholder,
  searchable: searchableProp,
  items,
  selectedIds,
  onSelect,
  minSelect,
  maxSelect,
  filterFn,
  headerRight,
  listHeader,
  sortColumns,
  primaryColumnLabel = 'Asset',
  initialSort,
  emptyMessage = 'No items found',
  onResetFilters,
  hasActiveFilters = false,
  size = 'md',
  multiSelect = false,
  applyLabel = 'Apply',
  labels,
  groups,
  presets,
}: SelectionModalProps) {
  const L = { ...SELECTION_LABELS, ...labels };
  const searchable = searchableProp ?? items.length > SEARCH_HIDDEN_UP_TO;
  const [search, setSearch] = useState('');
  const [tempSelected, setTempSelected] = useState<string[]>(selectedIds);
  useEffect(() => {
    if (!isOpen) return;
    setTempSelected(selectedIds);
    setSearch('');
  }, [isOpen]);

  const isMulti = multiSelect || (maxSelect !== undefined && maxSelect !== 1);
  const minSelections = minSelect ?? (isMulti ? 1 : 0);
  const maxSelections = maxSelect ?? (isMulti ? Infinity : 1);

  const handleToggle = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (item?.disabled) return;
    if (isMulti) {
      setTempSelected((prev) => {
        const idx = prev.indexOf(id);
        const isSelected = idx !== -1;
        if (isSelected && prev.length <= minSelections) {
          addNotification('warning', `At least ${minSelections} must remain selected`);
          return prev;
        }
        if (!isSelected && prev.length >= maxSelections) {
          addNotification('warning', `Maximum ${maxSelections} selections allowed`);
          return prev;
        }
        return isSelected ? prev.filter((_, i) => i !== idx) : [...prev, id];
      });
    } else {
      onSelect(id);
      onClose();
    }
  };

  /** Toggle a set (a section heading, a preset): all of its enabled ids picked -> drop them, else add the missing ones. */
  // Only ids of real, enabled rows count: a preset naming a row that is not in the list (or is off) never smuggles it into the selection.
  const live = (ids: readonly string[]) => ids.filter((id) => { const i = items.find((x) => x.id === id); return !!i && !i.disabled; });
  const toggleMany = (ids: readonly string[]) => {
    const on = live(ids);
    if (!on.length) return;
    setTempSelected((prev) => {
      if (on.every((id) => prev.includes(id))) {
        const next = prev.filter((id) => !on.includes(id));
        if (next.length < minSelections) { addNotification('warning', `At least ${minSelections} must remain selected`); return prev; }
        return next;
      }
      const next = [...new Set([...prev, ...on])];
      if (next.length > maxSelections) { addNotification('warning', `Maximum ${maxSelections} selections allowed`); return prev; }
      return next;
    });
  };
  const allOn = (ids: readonly string[]) => { const on = live(ids); return on.length > 0 && on.every((id) => tempSelected.includes(id)); };

  const view = useSelectionView({
    items, search, selected: tempSelected, onToggle: handleToggle, onToggleMany: isMulti ? toggleMany : undefined, filterFn, sortColumns, primaryColumnLabel, initialSort, resetKey: isOpen, groups, enabled: isOpen, multi: isMulti, emptyMessage,
    onResetFilters: onResetFilters || (() => setSearch('')), hasActiveFilters, labels,
  });

  // Counted over what Select All can actually reach: disabled rows are skipped there, so
  // comparing against `items.length` left the label stuck on 'Select All' forever.
  const selectableIds = view.filtered.filter((item) => !item.disabled).map((item) => item.id);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => tempSelected.includes(id));
  const handleSelectAll = () => setTempSelected((prev) => [...new Set([...prev, ...selectableIds])]); // only what the search leaves visible
  const handleDeselectAll = () => {
    const next = tempSelected.filter((id) => !selectableIds.includes(id));
    setTempSelected(next.length >= minSelections ? next : tempSelected.slice(0, minSelections));
  };
  const handleApply = () => {
    if (tempSelected.length < minSelections) {
      addNotification('error', `Select at least ${minSelections}`);
      return;
    }
    onSelect(tempSelected);
    onClose();
  };

  // No search field: the arrows rove the rows (the keys are the card's, not an input's) and focus starts on the picked row, else the first.
  const rowEls = (card: ParentNode) => [...card.querySelectorAll<HTMLElement>('[data-sel-row]:not(:disabled)')];
  const rowKeys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = rowEls(e.currentTarget as HTMLElement);
    if (!rows.length) return;
    e.preventDefault();
    const at = rows.indexOf(document.activeElement as HTMLElement);
    rows[(at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]!.focus();
  };
  const focusRow = (card: HTMLElement) => {
    const rows = rowEls(card);
    (rows.find((r) => r.getAttribute('aria-current') === 'true' || r.getAttribute('aria-pressed') === 'true') ?? rows[0])?.focus();
  };

  // One block ABOVE the scroller, not a sticky pinned inside it: whatever the surface put above
  // the list - identity row, sort header, or both stacked - is a sibling of the rows, so the
  // scrollbar runs beside the rows alone instead of the whole panel. See `ScrollPane`.
  const presetBar =
    isMulti && presets?.length ? (
      <div className={cn(MODAL_PADDING, 'flex flex-wrap items-center gap-1.5 py-2')} role="group" aria-label={L.quickPicks}>
        {presets.map((p) => {
          const on = allOn(p.ids);
          return (
            <Button key={p.id} size="sm" active={on} aria-pressed={on} disabled={!live(p.ids).length} onClick={() => toggleMany(p.ids)}>
              {p.label}
            </Button>
          );
        })}
      </div>
    ) : null;
  const pinnedHeader =
    listHeader || view.header || presetBar ? (
      <>
        {listHeader}
        {presetBar}
        {view.header}
      </>
    ) : null;

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      info={info}
      headerType={searchableProp === false ? 'title' : 'input'}
      placeholder={searchPlaceholder ?? `${title}…`}
      searchValue={search}
      onSearchChange={setSearch}
      onSearchKeyDown={view.keyDown}
      onBodyKeyDown={searchable ? undefined : rowKeys}
      onOpened={searchable ? undefined : focusRow}
      size={size}
      headerRight={headerRight}
      bodyHeader={pinnedHeader}
      footerNav={
        <KeyboardShortcutGroup
          shortcuts={[
            { keys: '↑↓', label: L.navigate },
            { keys: 'Enter', label: isMulti ? L.toggle : L.select },
            { keys: 'Esc', label: L.close },
          ]}
        />
      }
      footerContent={
        isMulti ? (
          <FormRow
            label={L.selected(tempSelected.length)}
            labelClassName="text-sm text-fg-2"
            value={
              <div className="flex items-center gap-2">
                <Button
                  size="default"
                  onClick={allSelected ? handleDeselectAll : handleSelectAll}
                  disabled={allSelected && tempSelected.length === minSelections}
                >
                  {allSelected
                    ? minSelections > 0
                      ? L.unselectAllBut(minSelections)
                      : L.unselectAll
                    : L.selectAll}
                </Button>
                <Button variant="primary" size="default" onClick={handleApply}>
                  {applyLabel}
                </Button>
              </div>
            }
          />
        ) : undefined
      }
    >
      {view.body}
    </BaseModal>
  );
}


interface FilterButtonProps {
  label: string;
  options: SelectionItem[];
  selected: string[];
  maxVisible?: number;
  onClick: () => void;
  partialFilter?: boolean;
  onClear?: () => void;
}

export function FilterButton({
  label,
  options,
  selected,
  maxVisible = 3,
  onClick,
  partialFilter = false,
  onClear,
}: FilterButtonProps) {
  const selectedOptions = options.filter((opt) => selected.includes(opt.id));
  const visibleOptions = selectedOptions.slice(0, maxVisible);
  const remainingCount = Math.max(0, selectedOptions.length - maxVisible);

  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 h-[var(--ctl-m)] px-2.5 rounded-sm transition-colors bg-bg-primary border border-primary"
    >
      <span className="text-sm text-primary font-medium">{label}</span>
      <div className="flex items-center gap-0.5">
        {visibleOptions.length === 0 ? (
          <MaskIcon src="/icons/filter-on.svg" size="md" color="var(--fg-primary)" />
        ) : (
          <>
            {visibleOptions.map((opt) => {
              const iconSrc = opt.miniIcon || opt.icon;
              return isStringIcon(iconSrc) && isSvgPath(iconSrc) ? (
                partialFilter ? (
                  <div key={opt.id} className="relative w-5 h-5" title={opt.label}>
                    <img src={iconSrc} alt={opt.label} className="w-5 h-5 rounded-full" />
                    <div
                      className="absolute inset-0 rounded-full pointer-events-none bg-primary opacity-50"
                      style={{ mixBlendMode: 'multiply' }}
                    />
                  </div>
                ) : (
                  <MaskIcon
                    key={opt.id}
                    src={iconSrc}
                    size="md"
                    color="var(--fg-primary)"
                    aria-label={opt.label}
                  />
                )
              ) : (
                <div
                  key={opt.id}
                  title={opt.label}
                  className="w-5 h-5 flex items-center justify-center text-primary [&>*]:!w-5 [&>*]:!h-5"
                >
                  {renderIcon(iconSrc, 'w-5 h-5')}
                </div>
              );
            })}
            {remainingCount > 0 && (
              <span className="text-sm text-primary font-semibold pl-0.5">+{remainingCount}</span>
            )}
            {onClear && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClear();
                }}
                className="ml-0.5 flex items-center justify-center w-4 h-4 hover:bg-bg-3 rounded-sm text-primary transition-colors"
                title="Clear filter"
              >
                <Icon name="x" className="w-3 h-3" />
              </button>
            )}
          </>
        )}
      </div>
    </button>
  );
}
