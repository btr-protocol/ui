/**
 * The floating readout of a metrics chart: the bucket's date and every visible series' figure, top left under the
 * header. It sits on the plot's own corner (`left-3`, the header title's `px-3`), never takes the pointer, and reads a
 * signal, so a cursor move re-renders this box alone. Up to 6 rows stack in one column; more flow into two.
 */
import type { ReadonlySignal } from '@preact/signals';
import { timeLabel } from '../lib/chart';
import { cn } from '../lib/cn';
import { type ReadoutRow, readoutRows } from './readout';
import type { HiddenTest, MetricSeriesSpec } from './metricChartMath';

/** Rows beyond this flow into a second column, so a 13-leg chart stays a few lines tall. */
const ONE_COLUMN_ROWS = 6;

export interface ChartReadoutProps {
  /** The hovered bucket (ms), null at rest. */
  at: ReadonlySignal<number | null>;
  series: readonly MetricSeriesSpec[];
  hidden: HiddenTest;
  fmtOf: (s: MetricSeriesSpec) => (v: number) => string;
}

function Row({ row }: { row: ReadoutRow }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 whitespace-nowrap', row.total && 'mt-0.5 border-t border-border pt-0.5 font-semibold')}>
      {!row.total && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: row.color }} />}
      <span className="min-w-0 truncate text-fg-1">{row.label}</span>
      <span className="ml-auto pl-2 tabular-nums text-fg-0">{row.text}</span>
    </div>
  );
}

export function ChartReadout({ at, series, hidden, fmtOf }: ChartReadoutProps) {
  const r = readoutRows({ series, hidden, at: at.value, fmtOf });
  if (r.time == null || r.rows.length === 0) return null;
  const twoColumns = r.rows.length > ONE_COLUMN_ROWS;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-3 top-1 z-base -ml-1.5 max-h-full max-w-[min(20rem,calc(100%-1.5rem))] overflow-hidden rounded-sm bg-bg-1/80 px-1.5 py-0.5 font-numeric text-2xs leading-tight"
    >
      <div className="flex items-center gap-1.5 whitespace-nowrap text-fg-2 tabular-nums">
        {timeLabel(r.time)}
        {r.rest && <span className="text-fg-2">latest</span>}
      </div>
      <div
        className={cn('mt-0.5 grid gap-x-3', twoColumns && 'grid-flow-col')}
        style={twoColumns ? { gridTemplateRows: `repeat(${Math.ceil(r.rows.length / 2)}, auto)` } : undefined}
      >
        {r.rows.map((row) => (
          <Row key={row.id} row={row} />
        ))}
      </div>
    </div>
  );
}
