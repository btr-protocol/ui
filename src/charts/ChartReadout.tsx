/**
 * The floating readout of a metrics chart: the bucket's date and the figures of its drawn series (hidden ones skipped), top
 * left under the header. Past `READOUT_CAP` series it shows the cap best by `rank` (and the focused ones), a `Top 5`, `Worst 5`
 * or `Largest 5` caption by rank and a `+N more` cell, so nothing clips. It reads the readout signal the chart's paint writes, so a cursor move
 * re-renders this box alone, and it never takes the pointer.
 */
import type { ReadonlySignal } from '@preact/signals';
import { timeLabel } from '../lib/chart';
import { cn } from '../lib/cn';
import { Swatch } from './ChartShell';
import { READOUT_CAP, type Readout, type ReadoutRank, type ReadoutRow, pickRows } from './readout';

/** Cells past this flow into a second column. */
const ONE_COLUMN_CELLS = 6;
/** The box's anchor on the plot's top-left corner: `left-3` is the header title's gutter, `-ml-1.5` pulls the box's own `px-1.5` back so its text lines up under the title. */
const ANCHOR = 'left-3 top-1 -ml-1.5';
/** The box's width cap: 20 rem, and never wider than the plot less the gutter. */
const WIDTH = 'max-w-[min(20rem,calc(100%-1.5rem))]';
const NONE: ReadonlySet<string> = new Set();
/** The caption of a truncated box, by the rank it keeps: the largest readings, the lowest (worst) ones, or the largest absolute deviations. */
const CAPTION: Record<ReadoutRank, string> = { top: 'Top', worst: 'Worst', deviation: 'Largest' };

export interface ChartReadoutProps {
  /** The chart's readout (null before the first paint). */
  readout: ReadonlySignal<Readout | null>;
  /** How truncated series rank (default `top`). */
  rank?: ReadoutRank;
  /** The series ids the reader is on (hovered or focused in the legend or a table): always shown. */
  focus?: ReadonlySignal<ReadonlySet<string>>;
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

export function ChartReadout({ readout, rank = 'top', focus }: ChartReadoutProps) {
  const r = readout.value;
  if (r?.time == null) return null;
  const drawn = r.rows.filter((x) => !x.hidden);
  if (drawn.length === 0) return null;
  const { rows, more } = pickRows(drawn, rank, focus?.value ?? NONE);
  const cells = rows.length + (more > 0 ? 1 : 0);
  const twoColumns = cells > ONE_COLUMN_CELLS;
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute z-base rounded-sm bg-bg-1/80 px-1.5 py-0.5 font-numeric text-2xs leading-tight', ANCHOR, WIDTH)}>
      <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-fg-2 tabular-nums">
        <span className="shrink-0">{timeLabel(r.time / 1000)}</span>
        {r.rest && <span className="shrink-0">latest</span>}
        {more > 0 && <span className="ml-auto min-w-0 truncate">{`${CAPTION[rank]} ${READOUT_CAP}`}</span>}
      </div>
      <div
        className={cn('mt-0.5 grid auto-cols-[minmax(0,1fr)] gap-x-3', twoColumns && 'grid-flow-col')}
        style={twoColumns ? { gridTemplateRows: `repeat(${Math.ceil(cells / 2)}, auto)` } : undefined}
      >
        {rows.map((row) => (
          <Row key={row.id} row={row} />
        ))}
        {more > 0 && <span className="whitespace-nowrap text-fg-2">{`+${more} more`}</span>}
      </div>
    </div>
  );
}
