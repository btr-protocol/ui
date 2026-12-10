import { describe, expect, test } from 'bun:test';
import { isGlobal, pickRows, readoutRows, READOUT_LEG_CAP, splitRows, type ReadoutRow } from './readout';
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

  test('hidden: flagged, still in the Total, out of the Selected', () => {
    const r = read([ser('p', { stack: true, points: [pt(S, 1)] }), ser('q', { stack: true, points: [pt(S, 5)] }), ser('r', { stack: true, points: [pt(S, 2)] })], S, hiddenBy(new Set(['q'])));
    expect(r.rows.map((x) => x.id)).toEqual(['p', 'q', 'r', 'total:0', 'selected:0']);
    expect(r.rows.find((x) => x.id === 'q')).toMatchObject({ hidden: true, text: '5.00' });
    expect(r.rows.find((x) => x.id === 'total:0')).toMatchObject({ value: 8 });
    expect(r.rows.find((x) => x.id === 'selected:0')).toMatchObject({ value: 3 });
  });

  test('Selected: the visible legs summed, labelled exactly, only while a leg is hidden', () => {
    const legs = [ser('p', { stack: true, points: [pt(S, 1)] }), ser('q', { stack: true, points: [pt(S, 5)] }), ser('r', { stack: true, points: [pt(S, 2)] })];
    const hiddenQ = read(legs, S, hiddenBy(new Set(['q'])));
    expect(hiddenQ.rows.find((x) => x.selected)).toMatchObject({ id: 'selected:0', label: 'Selected', value: 3, text: '3.00', selected: true });
    expect(read(legs, S).rows.some((x) => x.selected)).toBe(false);
  });

  test('Selected: a single visible leg with nothing hidden gives no Selected', () => {
    expect(read([ser('p', { stack: true })], S).rows.some((x) => x.selected)).toBe(false);
  });

  test('Selected: a hidden pinned zone or overlay does not trigger it', () => {
    const legs = [ser('p', { stack: true }), ser('q', { stack: true })];
    const zone = read([...legs, ser('zone', { pinned: true, points: [pt(S, 50)] })], S, hiddenBy(new Set(['zone'])));
    expect(zone.rows.some((x) => x.selected)).toBe(false);
    const overlay = read([...legs, ser('agg', { overlay: true, stack: true, points: [pt(S, 50)] })], S, hiddenBy(new Set(['agg'])));
    expect(overlay.rows.some((x) => x.selected)).toBe(false);
  });

  test('Selected: an overlay or a pinned aggregate is not summed; a missing visible reading dashes it', () => {
    const series = [
      ser('a', { stack: true, points: [pt(S, 1)] }),
      ser('agg', { overlay: true, stack: true, points: [pt(S, 99)] }),
      ser('zone', { pinned: true, points: [pt(S, 50)] }),
      ser('gone', { stack: true, points: [pt(S, 4)] }),
    ];
    const r = read(series, S, hiddenBy(new Set(['gone'])));
    expect(r.rows.find((x) => x.selected)).toMatchObject({ value: 1, text: '1.00' });
    const gap = read([ser('a', { stack: true, points: [pt(S, null)] }), ser('b', { stack: true, points: [pt(S, 2)] }), ser('c', { stack: true, points: [pt(S, 3)] })], S, hiddenBy(new Set(['c'])));
    expect(gap.rows.find((x) => x.selected)).toMatchObject({ value: null, text: '-' });
  });

  test('Selected: absent when every leg of the pane is hidden', () => {
    const r = read([ser('a', { stack: true }), ser('b', { stack: true })], S, hiddenBy(new Set(['a', 'b'])));
    expect(r.rows.some((x) => x.selected)).toBe(false);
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

const row = (id: string, value: number | null, over: Partial<ReadoutRow> = {}): ReadoutRow => ({ id, label: id, text: String(value), value, pane: 0, hidden: false, ...over });
const NONE_FOCUS: ReadonlySet<string> = new Set();
describe('pickRows', () => {
  const seven = [1, 5, 3, 7, 2, 6, 4].map((v, i) => row(`s${i}`, v));
  const ids = (rows: ReadoutRow[]) => rows.map((r) => r.id);

  test('at most cap + 1 series show whole, no more', () => {
    const six = seven.slice(0, 6);
    expect(pickRows(six, 'top', NONE_FOCUS)).toEqual({ rows: six, more: 0 });
  });

  test('top keeps the cap largest, in declaration order', () => {
    const r = pickRows(seven, 'top', NONE_FOCUS);
    expect(ids(r.rows)).toEqual(['s1', 's2', 's3', 's5', 's6']);
    expect(r.more).toBe(2);
  });

  test('worst keeps the lowest readings (coverage, uptime, markout)', () => {
    const r = pickRows(seven, 'worst', NONE_FOCUS);
    expect(ids(r.rows)).toEqual(['s0', 's1', 's2', 's4', 's6']);
    expect(r.more).toBe(2);
  });

  test('deviation keeps the largest absolute readings (skew), either sign', () => {
    const signed = [3, -9, 1, -4, 8, 2, -7].map((v, i) => row(`s${i}`, v));
    expect(ids(pickRows(signed, 'deviation', NONE_FOCUS).rows)).toEqual(['s0', 's1', 's3', 's4', 's6']);
  });

  test('a missing reading ranks last under every rank', () => {
    const gap = seven.map((r, i) => (i === 3 ? row('s3', null) : r));
    expect(ids(pickRows(gap, 'top', NONE_FOCUS).rows)).not.toContain('s3');
    expect(ids(pickRows(gap, 'worst', NONE_FOCUS).rows)).not.toContain('s3');
  });

  test('the focused series shows past the cap and takes the weakest slot', () => {
    const r = pickRows(seven, 'top', new Set(['s0']));
    expect(ids(r.rows)).toContain('s0');
    expect(r.rows.length).toBe(5);
    expect(r.more).toBe(2);
  });

  test('totals and pinned rows never count toward the cap', () => {
    const rows = [...seven, row('zone', -10, { pinned: true }), row('total:0', 99, { total: true })];
    const r = pickRows(rows, 'worst', NONE_FOCUS);
    expect(ids(r.rows)).toEqual(expect.arrayContaining(['zone', 'total:0']));
    expect(r.rows.length).toBe(7);
    expect(r.more).toBe(2);
  });

  test('split: the worst legs on the left, globals (pinned, Total, Selected) on the right', () => {
    const stacked = [ser('a', { stack: true, points: [pt(S, 1)] }), ser('b', { stack: true, points: [pt(S, 2)] }), ser('zone', { pinned: true, points: [pt(S, -10)] })];
    const rows = read([...stacked, ser('c', { stack: true, points: [pt(S, 3)] }), ser('d', { stack: true, points: [pt(S, 4)] }), ser('e', { stack: true, points: [pt(S, 5)] })]).rows;
    const s = splitRows(rows, 'worst', NONE_FOCUS);
    expect(READOUT_LEG_CAP).toBe(3);
    expect(s.legs.rows.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(s.legs.more).toBe(2);
    expect(s.globals.map((x) => x.id)).toEqual(['zone', 'total:0']);
  });

  test('split: legs never include a global row, and a global never counts toward the leg cap', () => {
    const rows = [...seven, row('zone', -10, { pinned: true }), row('total:0', 99, { total: true }), row('selected:0', 7, { selected: true })];
    const s = splitRows(rows, 'top', NONE_FOCUS);
    expect(s.legs.rows.every((r) => !isGlobal(r))).toBe(true);
    expect(s.legs.rows).toHaveLength(3);
    expect(s.globals.map((r) => r.id)).toEqual(['zone', 'total:0', 'selected:0']);
  });

  test('split: four legs show whole (one over the leg cap is not a +1 more)', () => {
    const four = seven.slice(0, 4);
    expect(splitRows(four, 'top', NONE_FOCUS)).toEqual({ legs: { rows: four, more: 0 }, globals: [] });
  });

  test('isGlobal: pinned, total and selected rows; never a plain leg', () => {
    expect(isGlobal(row('a', 1))).toBe(false);
    expect(isGlobal(row('a', 1, { pinned: true }))).toBe(true);
    expect(isGlobal(row('total:0', 1, { total: true }))).toBe(true);
    expect(isGlobal(row('selected:0', 1, { selected: true }))).toBe(true);
  });

  test('a pinned spec flows into its readout row', () => {
    const r = read([ser('zone', { pinned: true }), ser('leg')]);
    expect(r.rows.find((x) => x.id === 'zone')?.pinned).toBe(true);
    expect(r.rows.find((x) => x.id === 'leg')?.pinned).toBe(false);
  });

  test('mixed focus: a focused row inside the top stays, one outside joins it', () => {
    // Values [9,8,7,6,5,1,2]: top 5 is s0..s4; s4 is inside it, s6 is outside. Hovered s4 must not drop.
    const vals = [9, 8, 7, 6, 5, 1, 2].map((v, i) => row(`s${i}`, v));
    const r = pickRows(vals, 'top', new Set(['s4', 's6']));
    expect(ids(r.rows)).toEqual(['s0', 's1', 's2', 's4', 's6']);
    expect(r.more).toBe(2);
  });

  test('focus set beyond the cap: every focused row shows, nothing else', () => {
    const r = pickRows(seven, 'top', new Set(['s0', 's1', 's2', 's3', 's4', 's5']));
    expect(ids(r.rows)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6']);
    expect(r.more).toBe(0);
  });

  test('one series left out of seven shows whole, no +1 more', () => {
    const r = pickRows(seven, 'top', new Set(['s0', 's1', 's2', 's3', 's4', 's5']));
    expect(r.more).toBe(0);
    expect(r.rows).toHaveLength(7);
  });

  test('a non-finite reading ranks last under top and deviation', () => {
    const inf = seven.map((r, i) => (i === 3 ? row('s3', Infinity) : r));
    expect(ids(pickRows(inf, 'top', NONE_FOCUS).rows)).not.toContain('s3');
    expect(ids(pickRows(inf, 'deviation', NONE_FOCUS).rows)).not.toContain('s3');
    const nan = seven.map((r, i) => (i === 3 ? row('s3', NaN) : r));
    expect(ids(pickRows(nan, 'worst', NONE_FOCUS).rows)).not.toContain('s3');
  });

  test('pinned row stays and the cap applies to the other series', () => {
    const rows = [...seven, row('zone', -10, { pinned: true })];
    const r = pickRows(rows, 'top', new Set(['s2']));
    expect(ids(r.rows)).toEqual(['s1', 's2', 's3', 's5', 's6', 'zone']);
    expect(r.more).toBe(2);
  });
});
