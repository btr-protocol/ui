// ChartShell: the one chart frame. Family contract shared with Table/Panel - `loading` +
// `loadingTitle`, empty as `empty` + `emptyMessage`/`emptyTitle`. `title` is the watermark;
// the header bar is ChartHeader (same scale as PanelTitle).
import { PageState } from '../ui/Feedback';
import { DataSpinner } from '../ui/Spinner';
import { cn } from '../lib/cn';
import { LOADING_DEADLINE_MS } from '../lib/cell';
import { useLoadingDeadline, useSince } from '../lib/useLoading';
import type { ComponentChildren, JSX } from 'preact';
import { HEADER_TITLE } from '../ui/toolbar';

interface ChartShellProps {
  title?: string;
  watermarkStyle?: JSX.CSSProperties;
  watermarkBoxStyle?: JSX.CSSProperties;
  loading?: boolean;
  loadingTitle?: string;
  empty?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  height?: number;
  className?: string;
  children?: ComponentChildren;
}

/** Size against the actual chart width, reserving the axis and horizontal padding. */
const watermarkSize = (title: string) =>
  `clamp(0.625rem, calc((100cqw - 5.25rem) / ${0.6 * Math.max(title.length, 1)}), 3.75rem)`;

/** The colour key of a legend or readout row: one square, the same size everywhere. `data-sw` = the part a linked-row fade dims (text never fades). */
export function Swatch({ color }: { color?: string }) {
  return <span aria-hidden="true" data-sw className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: color }} />;
}

export function ChartHeader({ title, className }: { title: string; className?: string }) {
  return (
    <div className={cn('px-3 pt-1.5 pb-0.5 shrink-0', className)}>
      <h3 className={cn(HEADER_TITLE, 'truncate')}>{title}</h3>
    </div>
  );
}

export function ChartShell({
  title,
  watermarkStyle,
  watermarkBoxStyle,
  loading = false,
  loadingTitle = 'Loading chart',
  empty = false,
  emptyTitle,
  emptyMessage = 'No data in range',
  height,
  className,
  children,
}: ChartShellProps) {
  // A load past the deadline reads as unavailable, not as a spinner that never ends.
  const since = useSince(loading);
  useLoadingDeadline(loading ? since : undefined);
  const expired = loading && Date.now() - since >= LOADING_DEADLINE_MS;
  return (
    <div
      className={cn('relative isolate min-h-0 h-full', className)}
      style={{
        containerType: 'inline-size',
        ...(height ? { height: `min(${height}px, calc(100vw - 2rem), 85vh)` } : {}),
      }}
    >
      {children}
      {title && !loading && !empty && (
        <div
          // Dark only. Hidden on phones: the title is already the legend heading there, and the watermark ran under it.
          className="absolute inset-0 z-base flex max-sm:hidden items-center justify-center pointer-events-none [.light_&]:hidden"
          style={watermarkBoxStyle}
        >
          <div
            className="font-title font-semibold text-fg-3 opacity-10 whitespace-nowrap overflow-hidden px-4 max-w-full"
            style={watermarkStyle ?? { fontSize: watermarkSize(title) }}
          >
            {title}
          </div>
        </div>
      )}
      {loading && (
        <div className="absolute inset-0 z-overlay flex items-center justify-center bg-bg-0/80">
          {expired ? <PageState kind="error" title="Chart could not be read." /> : <DataSpinner label={loadingTitle} />}
        </div>
      )}
      {empty && !loading && (
        <div className="absolute inset-0 z-overlay flex items-center justify-center">
          {emptyTitle ? (
            <PageState kind="empty" title={emptyTitle} />
          ) : (
            <PageState kind="empty" message={emptyMessage} />
          )}
        </div>
      )}
    </div>
  );
}
