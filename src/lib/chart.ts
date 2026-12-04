/** Time-axis labels and the chart font, shared by the uPlot kit (`charts/uplot`). */

/** One Intl.DateTimeFormat per (locale, options): constructing one per tick or crosshair move is the hot cost. */
const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(o)}`;
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, o);
    dateFormats.set(key, f);
  }
  return f;
}

/** Time-axis ticks: a bare day number or clock time reads as noise. Day boundaries and months get a short
 *  date; the rest the clock. UTC, like the crosshair label. `type`: 0 year, 1 month, 2 day, 3 clock. */
export function tickMarkFormatter(time: number, type: number, locale = 'en-US'): string {
  const f = (o: Intl.DateTimeFormatOptions) =>
    dateFormat(locale, { timeZone: 'UTC', hourCycle: 'h23', ...o }).format(new Date(time * 1000));
  if (type === 0) return f({ year: 'numeric' });
  if (type === 1) return f({ month: 'short' });
  if (type === 2) return f({ month: 'short', day: 'numeric' });
  return f({ hour: '2-digit', minute: '2-digit' });
}

/** Crosshair time label, same UTC clock as the ticks: "Nov 6, 12:17". */
export const timeLabel = (time: number, locale = 'en-US') =>
  `${tickMarkFormatter(time, 2, locale)}, ${tickMarkFormatter(time, 3, locale)}`;

export const NUMERIC_FONT_FAMILY =
  '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
