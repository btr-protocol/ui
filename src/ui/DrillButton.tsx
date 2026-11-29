// DrillButton: the one way down a drill path. A 28px visible chip on a 40px hit area (44px under a
// coarse pointer); the caller shows it only on the single selected item that has children.
import ZoomIn from 'lucide-preact/dist/esm/icons/zoom-in.js';
import type { JSX } from 'preact';
import { cn } from '../lib/cn';

export interface DrillButtonProps {
  /** What it zooms into ("Kyber"): the accessible name is "Zoom into Kyber". */
  label: string;
  onClick: () => void;
  className?: string;
  style?: JSX.CSSProperties;
}

export function DrillButton({ label, onClick, className, style }: DrillButtonProps) {
  return (
    <button
      type="button"
      aria-label={`Zoom into ${label}`}
      title={`Zoom into ${label}`}
      onClick={(e) => {
        // The chip sits on a selectable item: zooming must not also toggle it.
        e.stopPropagation();
        onClick();
      }}
      style={style}
      className={cn(
        'relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-bg-1 text-fg-1 shadow-sm transition-colors hover:text-fg-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        "before:absolute before:-inset-1.5 before:content-[''] [@media(pointer:coarse)]:before:-inset-2",
        className,
      )}
    >
      <ZoomIn size={16} aria-hidden="true" />
    </button>
  );
}
