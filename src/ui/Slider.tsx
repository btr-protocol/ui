import { cn } from '../lib/cn';
import type { HTMLAttributes, Ref } from 'preact';
import { useCallback, useMemo, useRef, useState } from 'preact/hooks';

export interface SliderProps extends Omit<HTMLAttributes<HTMLDivElement>, 'value' | 'defaultValue' | 'children' | 'ref'> {
  value?: number[];
  defaultValue?: number[];
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  className?: string;
  onValueChange?: (value: number[]) => void;
  showValue?: boolean;
  formatValue?: (value: number) => string;
  showTicks?: boolean;
  tickCount?: number;
  readOnly?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export function Slider({
  value,
  defaultValue,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  className,
  onValueChange,
  showValue = true,
  formatValue,
  showTicks = false,
  tickCount = 5,
  readOnly = false,
  ref,
  ...rest
}: SliderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const sliderRef = useRef<HTMLDivElement>(null);

  const currentValue = value?.[0] ?? defaultValue?.[0] ?? min;
  const displayValue = formatValue ? formatValue(currentValue) : currentValue.toString();

  // Convert value to position (0 to 1)
  const valueToPosition = useCallback(
    (val: number): number => {
      return (val - min) / (max - min);
    },
    [min, max],
  );

  // Convert position (0 to 1) to value
  const positionToValue = useCallback(
    (pos: number): number => {
      const clampedPos = Math.max(0, Math.min(1, pos));
      const val = min + clampedPos * (max - min);
      const roundedVal = min + Math.round((val - min) / step) * step;
      return Math.min(Math.max(roundedVal, min), max);
    },
    [min, max, step],
  );

  const currentPosition = useMemo(() => {
    return Math.min(valueToPosition(currentValue), 1);
  }, [currentValue, valueToPosition]);

  // Pointer events + capture: one path for mouse, pen and finger (touch drags never produce mouse events).
  const setFromPointer = (e: PointerEvent) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    onValueChange?.([positionToValue((e.clientX - rect.left) / rect.width)]);
  };
  const handlePointerDown = (e: PointerEvent) => {
    if (disabled || readOnly) return;
    setIsDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setFromPointer(e);
  };
  const handlePointerMove = (e: PointerEvent) => {
    if (isDragging) setFromPointer(e);
  };
  const endDrag = () => setIsDragging(false);

  // Keyboard: arrows step, Home/End jump to the ends, Page keys take ten steps; the value snaps to
  // the range and only fires when it actually changed.
  const handleKeyDown = (e: KeyboardEvent) => {
    if (disabled || readOnly) return;
    let raw: number;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        raw = currentValue + step;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        raw = currentValue - step;
        break;
      case 'PageUp':
        raw = currentValue + step * 10;
        break;
      case 'PageDown':
        raw = currentValue - step * 10;
        break;
      case 'Home':
        raw = min;
        break;
      case 'End':
        raw = max;
        break;
      default:
        return;
    }
    e.preventDefault();
    // Same min-relative grid as the pointer snap: an off-grid value lands on the nearest step.
    const snapped = min + Math.round((raw - min) / step) * step;
    const next = Math.min(max, Math.max(min, Number(snapped.toPrecision(12))));
    if (next !== currentValue) onValueChange?.([next]);
  };

  // Generate tick marks
  const ticks = useMemo(() => {
    if (!showTicks) return [];
    const tickArray = [];
    const tickStep = (max - min) / (tickCount - 1);
    for (let i = 0; i < tickCount; i++) {
      const tickValue = min + i * tickStep;
      const rawPosition = ((tickValue - min) / (max - min)) * 100;
      const position = 2 + rawPosition * 0.96;
      tickArray.push({ value: tickValue, position });
    }
    return tickArray;
  }, [showTicks, min, max, tickCount]);

  return (
    <div ref={ref} className="flex items-center gap-2 w-full">
      <div className={cn('relative w-full', showTicks && 'mb-4')}>
        <div
          ref={sliderRef}
          {...rest}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={currentValue}
          aria-valuetext={displayValue}
          aria-orientation="horizontal"
          aria-disabled={disabled || undefined}
          aria-readonly={readOnly || undefined}
          className={cn(
            // `before` widens the hit area to ~30dp above/below the 6px track; touch-none hands the drag to us.
            'relative h-1.5 touch-none rounded-full cursor-pointer select-none bg-bg-3 slider-hit',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-0',
            disabled && 'opacity-50 cursor-not-allowed',
            readOnly && 'cursor-default',
            className,
          )}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={handleKeyDown}
        >
          {/* Track fill */}
          <div
            className="fc-fill absolute top-0 left-0 h-full bg-primary rounded-full transition-all duration-75"
            style={{ width: `${currentPosition * 100}%` }}
          />

          {/* Thumb */}
          {!readOnly && (
            <div
              className={cn(
                // The thumb fill (bg-ring, >= 3:1 on every surface) carries the control; its border
                // is the same quiet resting hairline as every other control.
                'fc-fill absolute top-1/2 w-3 h-3 coarse:w-5 coarse:h-5 bg-ring border border-border rounded-full transform -translate-y-1/2 -translate-x-1/2 transition-all duration-75 z-raised shadow-lg',
                isDragging && 'scale-110',
                !disabled && 'hover:scale-105',
                disabled && 'cursor-not-allowed',
              )}
              style={{ left: `${currentPosition * 100}%` }}
            />
          )}
        </div>

        {showTicks && (
          <div className="absolute left-0 right-0 top-full">
            {ticks.map((tick, i) => (
              <div
                key={i}
                className="absolute flex flex-col items-center -translate-x-1/2"
                style={{ left: `${tick.position}%` }}
              >
                <div className="w-px h-1 bg-fg-3" />
                {(i === 0 || i === ticks.length - 1 || i === Math.floor(ticks.length / 2)) && (
                  <span className="text-2xs text-fg-3 whitespace-nowrap leading-none">
                    {formatValue ? formatValue(tick.value) : Math.round(tick.value)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showValue && (
        <span className="text-sm font-semibold text-fg-0 tabular-nums min-w-10 text-right mb-3">
          {displayValue}
        </span>
      )}
    </div>
  );
}
