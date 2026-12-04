/**
 * Where the cross grid's crosses sit: calendar-nice time steps for the x axis and nice price steps
 * for the y axis. Pure, so the step choice is unit-tested per span.
 */

const HOUR = 3_600;
const DAY = 86_400;
/** 1970-01-01 was a Thursday; Mondays are the days with `day % 7 === 4`. */
const MONDAY_MOD = 4;
/** Most crosses one x axis carries: the rule picks the finest step that keeps the count within it. */
export const MAX_X_CROSSES = 12;

export type TimeStep = { label: string; hours?: number; days?: number; weeks?: boolean; months?: number };

/** Finest first. Hours and days are UTC-aligned from the epoch, weeks start on Monday, months on the 1st. */
export const TIME_STEPS: readonly TimeStep[] = [
  { label: '1h', hours: 1 },
  { label: '3h', hours: 3 },
  { label: '6h', hours: 6 },
  { label: '12h', hours: 12 },
  { label: '1d', days: 1 },
  { label: '1w', weeks: true },
  { label: '1mo', months: 1 },
  { label: '3mo', months: 3 },
  { label: '1y', months: 12 },
];

/**
 * The UTC-aligned times (seconds) of one step inside [fromSec, toSec]. Stops once it holds more than
 * `limit` (a dense step over a long span is never built out in full): the caller only needs to know
 * the count is over the cap.
 */
export function ticksOf(
  step: TimeStep,
  fromSec: number,
  toSec: number,
  limit = Infinity,
): number[] {
  const out: number[] = [];
  if (toSec < fromSec) return out;
  if (step.months) {
    const start = new Date(fromSec * 1000);
    let y = start.getUTCFullYear();
    let m = start.getUTCMonth();
    // The first month boundary at/after `fromSec`, stepped by whole months from January.
    m = Math.ceil(m / step.months) * step.months;
    for (let guard = 0; guard < 2000; guard++) {
      if (m >= 12) {
        y += Math.floor(m / 12);
        m %= 12;
      }
      const t = Date.UTC(y, m, 1) / 1000;
      if (t > toSec) break;
      if (t >= fromSec) out.push(t);
      if (out.length > limit) break;
      m += step.months;
    }
    return out;
  }
  if (step.weeks) {
    for (let d = Math.ceil(fromSec / DAY); d * DAY <= toSec && out.length <= limit; d++) {
      if (((d % 7) + 7) % 7 === MONDAY_MOD) out.push(d * DAY);
    }
    return out;
  }
  const every = (step.days ?? 0) * DAY || (step.hours ?? 0) * HOUR;
  for (let t = Math.ceil(fromSec / every) * every; t <= toSec && out.length <= limit; t += every)
    out.push(t);
  return out;
}

/**
 * The x crosses of a window: the finest calendar step whose ticks number at most `MAX_X_CROSSES`.
 * 24h gets every 3h, 7d daily, 30d weekly, a year monthly (3 years quarterly, to stay within 12).
 * `fromMs`/`toMs` are the group window, so every chart of a group gets the same times.
 */
export function crossTimes(fromMs: number, toMs: number): { step: string; times: number[] } {
  const fromSec = fromMs / 1000;
  const toSec = toMs / 1000;
  for (const step of TIME_STEPS) {
    const times = ticksOf(step, fromSec, toSec, MAX_X_CROSSES);
    if (times.length <= MAX_X_CROSSES) return { step: step.label, times };
  }
  // Beyond the monthly-to-yearly ladder (over 12 years): the smallest whole-year multiple that keeps
  // the count within the cap. Never zero crosses: a multi-century span still gets its years.
  for (const years of YEAR_MULTIPLES) {
    const times = yearly(years, fromSec, toSec);
    if (times.length > 0 && times.length <= MAX_X_CROSSES) return { step: `${years}y`, times };
  }
  const last = YEAR_MULTIPLES[YEAR_MULTIPLES.length - 1]!;
  return { step: `${last}y`, times: yearly(last, fromSec, toSec).slice(0, MAX_X_CROSSES) };
}

/** Year multiples, finest first. */
const YEAR_MULTIPLES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] as const;

/** Jan 1 of every `years`-th year (years divisible by `years`) inside [fromSec, toSec]. */
function yearly(years: number, fromSec: number, toSec: number): number[] {
  const out: number[] = [];
  const y0 = new Date(fromSec * 1000).getUTCFullYear();
  const y1 = new Date(toSec * 1000).getUTCFullYear();
  for (let y = Math.ceil(y0 / years) * years; y <= y1 && out.length <= MAX_X_CROSSES; y += years) {
    const t = Date.UTC(y, 0, 1) / 1000;
    if (t >= fromSec && t <= toSec) out.push(t);
  }
  return out;
}

const NICE_MANTISSAS = [1, 2, 2.5, 5] as const;

/**
 * A nice price step for a visible range: the 1-2-2.5-5 step whose count of ticks is closest to
 * five, so a range carries about 4 to 6 crosses (a narrow range that no nice step lands in
 * exactly falls to the closest count, 3 to 7). Non-positive or non-finite ranges have no step.
 */
export function niceYStep(range: number): number {
  if (!(range > 0) || !Number.isFinite(range)) return 0;
  const decade = Math.pow(10, Math.floor(Math.log10(range)) - 1);
  let best = 0;
  let bestErr = Infinity;
  for (let d = 0; d < 4; d++) {
    for (const m of NICE_MANTISSAS) {
      const step = m * decade * Math.pow(10, d);
      const err = Math.abs(range / step - 5);
      if (err < bestErr) {
        bestErr = err;
        best = step;
      }
    }
  }
  return best;
}

/** The y crosses of a price range [lo, hi]: multiples of its nice step inside it. */
export function yTicks(lo: number, hi: number): number[] {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const step = niceYStep(b - a);
  if (step === 0) return [];
  const out: number[] = [];
  for (let p = Math.ceil(a / step) * step; p <= b + step * 1e-9; p += step) {
    out.push(Number(p.toFixed(12)));
  }
  return out;
}
