import { describe, expect, test } from 'bun:test';
import { readoutRows } from './readout';
import { type HiddenTest, type MetricSeriesSpec, hiddenBy } from './metricChartMath';

const S = 1000;
const pt = (t: number, v: number | null, lo?: number | null) => ({ t, v, ...(lo === undefined ? {} : { lo }) });
const ser = (id: string, over: Partial<MetricSeriesSpec> = {}): MetricSeriesSpec => ({
  id,
  label: id.toUpperCase(),
  type: 'area',
  color: '#123456',
  points: [pt(S, 1), pt(2 * S, 2)],
  ...over,
});
const fmtOf = () => (v: number) => v.toFixed(2);
const none: HiddenTest = () => false;
const read = (series: MetricSeriesSpec[], at: number | null = S, hidden: HiddenTest = none) => readoutRows({ series, hidden, at, fmtOf });

describe('readoutRows', () => {
  test('rows: pane order then declared', () => {
    const r = read([ser('a'), ser('b', { pane: 1 }), ser('c')]);
    expect(r.rows.map((x) => x.id)).toEqual(['a', 'c', 'b']);
    expect(r.rows.map((x) => x.pane)).toEqual([0, 0, 1]);
  });

  test('hover: bucket, rest: latest', () => {
    const s = [ser('a')];
    expect(read(s, S).rows[0]).toMatchObject({ value: 1, text: '1.00' });
    const rest = read(s, null);
    expect(rest.rest).toBe(true);
    expect(rest.time).toBe(2 * S);
    expect(rest.rows[0]).toMatchObject({ value: 2, text: '2.00' });
  });

  test('rest uses the resting figure', () => {
    const r = read([ser('a', { resting: 9 })], null);
    expect(r.rows[0]).toMatchObject({ value: 9, text: '9.00' });
  });

  test('stacked parts total', () => {
    const r = read([ser('p', { stack: true }), ser('q', { stack: true, points: [pt(S, 2)] })]);
    const total = r.rows.at(-1)!;
    expect(total).toMatchObject({ id: 'total:0', total: true, value: 3, text: '3.00', pane: 0 });
    expect(total.color).toBeUndefined();
  });

  test('no total: one part, overlay', () => {
    expect(read([ser('p', { stack: true })]).rows.some((x) => x.total)).toBe(false);
    const r = read([ser('p', { stack: true }), ser('q', { stack: true, points: [pt(S, 2)] }), ser('agg', { overlay: true, stack: true, points: [pt(S, 99)] })]);
    expect(r.rows.find((x) => x.total)).toMatchObject({ value: 3 });
  });

  test('missing leg: dashed row and dashed total, never a partial sum', () => {
    const r = read([ser('p', { stack: true }), ser('q', { stack: true, points: [pt(S, null)] })]);
    expect(r.rows[1]).toMatchObject({ id: 'q', text: '-', value: null });
    expect(r.rows.at(-1)).toMatchObject({ id: 'total:0', value: null, text: '-' });
  });

  test('no reading: dashed total', () => {
    const r = read([ser('p', { stack: true, points: [pt(S, null)] }), ser('q', { stack: true, points: [pt(S, null)] })]);
    expect(r.rows.at(-1)).toMatchObject({ text: '-', value: null });
  });

  test('hidden: flagged, out of the total, still printed for the legend', () => {
    const r = read([ser('p', { stack: true, points: [pt(S, 1)] }), ser('q', { stack: true, points: [pt(S, 5)] }), ser('r', { stack: true, points: [pt(S, 2)] })], S, hiddenBy(new Set(['q'])));
    expect(r.rows.map((x) => x.id)).toEqual(['p', 'q', 'r', 'total:0']);
    expect(r.rows.find((x) => x.id === 'q')).toMatchObject({ hidden: true, text: '5.00' });
    expect(r.rows.at(-1)).toMatchObject({ value: 3 });
  });

  test('no data: no time, dashed rows', () => {
    const r = read([ser('a', { points: [] })], null);
    expect(r.time).toBeNull();
    expect(r.rows.map((x) => x.text)).toEqual(['-']);
  });

  test('a range: band when hovered, its figure at rest', () => {
    const band = [ser('band', { type: 'range', points: [pt(S, 5, 1)] })];
    expect(read(band, S).rows[0]).toMatchObject({ value: 5, text: '5.00', band: '1.00-5.00' });
    expect(read(band, null).rows[0]).toMatchObject({ value: 5, text: '5.00' });
    expect(read(band, null).rows[0]?.band).toBeUndefined();
  });

  test('an inverted band reads low-high, as its fill does', () => {
    const band = [ser('band', { type: 'range', points: [pt(S, 1, 5)] })];
    expect(read(band, S).rows[0]).toMatchObject({ value: 1, band: '1.00-5.00' });
  });
});
