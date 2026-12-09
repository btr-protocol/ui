import { expect, test } from 'bun:test';
import { render } from 'preact-render-to-string';
import { Table, type TableColumn } from '../src';
import { useDom } from './dom';

useDom();

type Row = { v: number };

/** A heat column: `fill` returns the cell's paint (background and text colour), or nothing for no data. */
const columns: TableColumn<Row>[] = [
  { key: 'v', label: 'value', fill: (r) => (r.v < 0 ? undefined : { background: 'rgb(1 2 3)', color: 'rgb(4 5 6)' }) },
];

test('a column fill paints the cell background and text colour from its style object', () => {
  const html = render(<Table columns={columns} data={[{ v: 1 }]} rowKey={(r) => String(r.v)} />);
  expect(html).toContain('style="background:rgb(1 2 3);color:rgb(4 5 6);"');
});

test('a fill that returns nothing leaves the cell unstyled', () => {
  const html = render(<Table columns={columns} data={[{ v: -1 }]} rowKey={(r) => String(r.v)} />);
  expect(html).not.toContain('rgb(1 2 3)');
  expect(html).not.toContain('background:');
});
