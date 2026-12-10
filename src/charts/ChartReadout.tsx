/**
 * The floating readout of a metrics chart: the bucket's date and the figures of its drawn series (hidden ones skipped), top
 * left under the header. Past `READOUT_CAP` series it shows the cap best by `rank` (and the focused ones), a `Top 5`, `Worst 5`
 * or `Largest 5` caption by rank and a `+N more` cell, so nothing clips. It reads the readout signal the chart's paint writes, so a cursor move
 * re-renders this box alone, and it never takes the pointer.
 * `split` lays the box out in two columns: the legs (the cap `READOUT_LEG_CAP` best by `rank`) on the left, the global rows
 * (pinned aggregates and zones, each pane's Total and Selected) on the right, so a total never scrolls into the leg list.
 */
import type { ReadonlySignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { timeLabel } from '../lib/chart';
import { cn } from '../lib/cn';
import { Swatch } from './ChartShell';
import { READOUT_CAP, READOUT_LEG_CAP, type Readout, type ReadoutRank, type ReadoutRow, pickRows, splitRows } from './readout';

/** Cells past this flow into a second column. */
const ONE_COLUMN_CELLS = 6;
/** The box's anchor on the plot's top-left corner: `left-3` is the header title's gutter, `-ml-1.5` pulls the box's own `px-1.5` back so its text lines up under the title. */
const ANCHOR = 'left-3 top-1 -ml-1.5';
/** The box's width cap: 20 rem, and never wider than the plot less the gutter. */
const WIDTH = 'max-w-[min(20rem,calc(100%-1.5rem))]';
/** A two-column split box: 30 rem, and never wider than the plot less the gutter. A single column keeps `WIDTH`. */
const SPLIT_WIDTH = 'max-w-[min(30rem,calc(100%-1.5rem))]';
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
  /** Two columns: the worst legs on the left (`READOUT_LEG_CAP`), the global rows on the right. Default: one grid of `READOUT_CAP`. */
  split?: boolean;
}

function Row({ row }: { row: ReadoutRow }) {
  const summary = row.total === true || row.selected === true;
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 whitespace-nowrap', summary && 'mt-0.5 border-t border-border pt-0.5 font-semibold')}>
      {!summary && <Swatch color={row.color} />}
      <span className="min-w-0 truncate text-fg-1">{row.label}</span>
      <span className="ml-auto shrink-0 pl-2 tabular-nums text-fg-0">{row.band ?? row.text}</span>
    </div>
  );
}

const More = ({ n }: { n: number }) => <span className="whitespace-nowrap text-fg-2">{`+${n} more`}</span>;

/** One grid of every picked row, past `ONE_COLUMN_CELLS` in two columns. */
function FlatRows({ rows, more }: { rows: ReadoutRow[]; more: number }) {
  const cells = rows.length + (more > 0 ? 1 : 0);
  const twoColumns = cells > ONE_COLUMN_CELLS;
  return (
    <div
      className={cn('mt-0.5 grid auto-cols-[minmax(0,1fr)] gap-x-3', twoColumns && 'grid-flow-col')}
      style={twoColumns ? { gridTemplateRows: `repeat(${Math.ceil(cells / 2)}, auto)` } : undefined}
    >
      {rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
      {more > 0 && <More n={more} />}
    </div>
  );
}

/** Legs on the left (with their `+N more`), the global rows on the right; one column when either side is empty. */
function SplitRows({ legs, globals, twoColumns }: { legs: { rows: ReadoutRow[]; more: number }; globals: ReadoutRow[]; twoColumns: boolean }) {
  return (
    <div className={cn('mt-0.5 grid gap-x-3', twoColumns ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]')}>
      {legs.rows.length > 0 && (
        <div className="flex min-w-0 flex-col">
          {legs.rows.map((row) => (
            <Row key={row.id} row={row} />
          ))}
          {legs.more > 0 && <More n={legs.more} />}
        </div>
      )}
      {globals.length > 0 && (
        <div className="flex min-w-0 flex-col">
          {globals.map((row) => (
            <Row key={row.id} row={row} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The box itself: the anchor, the bucket's time and the caption; the body is the caller's grid. */
function Box({ time, rest, caption, wide, children }: { time: number; rest: boolean; caption?: string; wide: boolean; children: ComponentChildren }) {
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute z-base rounded-sm bg-bg-1/80 px-1.5 py-0.5 font-numeric text-2xs leading-tight', ANCHOR, wide ? SPLIT_WIDTH : WIDTH)}>
      <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-fg-2 tabular-nums">
        <span className="shrink-0">{timeLabel(time / 1000)}</span>
        {rest && <span className="shrink-0">latest</span>}
        {caption && <span className="ml-auto min-w-0 truncate">{caption}</span>}
      </div>
      {children}
    </div>
  );
}

export function ChartReadout({ readout, rank = 'top', focus, split = false }: ChartReadoutProps) {
  const r = readout.value;
  if (r?.time == null) return null;
  const drawn = r.rows.filter((x) => !x.hidden);
  if (drawn.length === 0) return null;
  const focused = focus?.value ?? NONE;
  if (split) {
    const picked = splitRows(drawn, rank, focused);
    const caption = picked.legs.more > 0 ? `${CAPTION[rank]} ${READOUT_LEG_CAP}` : undefined;
    // Two columns only when both sides have rows; a one-column box keeps the single-column width.
    const twoColumns = picked.legs.rows.length > 0 && picked.globals.length > 0;
    return (
      <Box time={r.time} rest={r.rest} caption={caption} wide={twoColumns}>
        <SplitRows legs={picked.legs} globals={picked.globals} twoColumns={twoColumns} />
      </Box>
    );
  }
  const { rows, more } = pickRows(drawn, rank, focused);
  const caption = more > 0 ? `${CAPTION[rank]} ${READOUT_CAP}` : undefined;
  return (
    <Box time={r.time} rest={r.rest} caption={caption} wide={false}>
      <FlatRows rows={rows} more={more} />
    </Box>
  );
}
