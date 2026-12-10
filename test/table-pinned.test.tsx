import { expect, test } from 'bun:test';
import { render } from 'preact-render-to-string';
import { Table, type TableColumn } from '../src';
import { useDom } from './dom';

useDom();

type Row = { name: string; v: number };
const columns: TableColumn<Row>[] = [
  { key: 'name', label: 'name' },
  { key: 'v', label: 'value' },
];
const data: Row[] = [
  { name: 'alpha', v: 1 },
  { name: 'beta', v: 2 },
];
const key = (r: Row) => r.name;
const pinned: Row[] = [
  { name: 'Total', v: 3 },
  { name: 'Selected', v: 1 },
];

test('pinned rows sit in the sticky header group, directly under the column header', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} pinned={pinned} />);
  expect(html).toContain('<thead class="sticky top-0 z-raised">');
  const head = html.slice(html.indexOf('<thead'), html.indexOf('</thead>'));
  expect(head).toContain('Total');
  expect(head.indexOf('value')).toBeLessThan(head.indexOf('Total'));
  expect(html.indexOf('Total')).toBeLessThan(html.indexOf('<tbody>'));
  expect(html).not.toContain('<tfoot');
});

test('Selected renders directly below Total, in the same sticky block, before the body', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} pinned={pinned} />);
  const head = html.slice(html.indexOf('<thead'), html.indexOf('</thead>'));
  expect(head.indexOf('Total')).toBeLessThan(head.indexOf('Selected'));
  expect(html.indexOf('Selected')).toBeLessThan(html.indexOf('<tbody>'));
});

test('no pinned rows: the header is still sticky, no pinned block', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} />);
  expect(html).toContain('<thead class="sticky top-0 z-raised">');
  expect(html).not.toContain('Total');
});

test('noHeader with pinned rows: the pinned block is its own sticky body, the header stays sr-only', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} noHeader pinned={pinned} />);
  expect(html).toContain('<thead class="sr-only">');
  expect(html).toContain('<tbody class="sticky top-0 z-raised">');
  expect(html.indexOf('Total')).toBeLessThan(html.indexOf('<tbody>'));
});

test('the table scroller carries the table-scroll class (scoped scrollbar track)', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} />);
  expect(html).toMatch(/class="table-scroll[ "]/);
});
