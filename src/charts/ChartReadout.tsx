/**
 * The floating readout of a metrics chart: the bucket's date and every drawn series' figure (hidden ones skipped), top left
 * under the header. It reads the readout signal the chart's paint writes, so a cursor move re-renders this box alone, and it
 * never takes the pointer. Cells past one column flow into two; past the cap the last cell reads `+N more`, so nothing clips.
 */
import type { ReadonlySignal } from '@preact/signals';
import { timeLabel } from '../lib/chart';
import { cn } from '../lib/cn';
import { Swatch } from './ChartShell';
import type { Readout, ReadoutRow } from './readout';

/** Cells past this flow into a second column. */
const ONE_COLUMN_CELLS = 6;
/** Two columns of seven: a 13-leg pane and its total fit; past this the last cell reads `+N more`. */
const MAX_CELLS = 14;
/** The box's anchor on the plot's top-left corner: `left-3` is the header title's gutter, `-ml-1.5` pulls the box's own `px-1.5` back so its text lines up under the title. */
const ANCHOR = 'left-3 top-1 -ml-1.5';
/** The box's width cap: 20 rem, and never wider than the plot less the gutter. */
const WIDTH = 'max-w-[min(20rem,calc(100%-1.5rem))]';

export interface ChartReadoutProps {
  /** The chart's readout (null before the first paint). */
  readout: ReadonlySignal<Readout | null>;
}

function Row({ row }: { row: ReadoutRow }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 whitespace-nowrap', row.total && 'mt-0.5 border-t border-border pt-0.5 font-semibold')}>
      {!row.total && <Swatch color={row.color} />}
      <span className="min-w-0 truncate text-fg-1">{row.label}</span>
      <span className="ml-auto shrink-0 pl-2 tabular-nums text-fg-0">{row.band ?? row.text}</span>
    </div>
  );
}

export function ChartReadout({ readout }: ChartReadoutProps) {
  const r = readout.value;
  if (r?.time == null) return null;
  const drawn = r.rows.filter((x) => !x.hidden);
  if (drawn.length === 0) return null;
  const cut = drawn.length > MAX_CELLS ? MAX_CELLS - 1 : drawn.length;
  const more = drawn.length - cut;
  const cells = cut + (more > 0 ? 1 : 0);
  const twoColumns = cells > ONE_COLUMN_CELLS;
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute z-base rounded-sm bg-bg-1/80 px-1.5 py-0.5 font-numeric text-2xs leading-tight', ANCHOR, WIDTH)}>
      <div className="flex items-center gap-1.5 whitespace-nowrap text-fg-2 tabular-nums">
        {timeLabel(r.time / 1000)}
        {r.rest && <span>latest</span>}
      </div>
      <div
        className={cn('mt-0.5 grid auto-cols-[minmax(0,1fr)] gap-x-3', twoColumns && 'grid-flow-col')}
        style={twoColumns ? { gridTemplateRows: `repeat(${Math.ceil(cells / 2)}, auto)` } : undefined}
      >
        {drawn.slice(0, cut).map((row) => (
          <Row key={row.id} row={row} />
        ))}
        {more > 0 && <span className="whitespace-nowrap text-fg-2">{`+${more} more`}</span>}
      </div>
    </div>
  );
}
