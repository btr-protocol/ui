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

test('pinned rows form a sticky-bottom tfoot after the body, so a Total stays in view', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} pinned={[{ name: 'Total', v: 3 }]} />);
  expect(html).toContain('<tfoot class="sticky bottom-0 z-raised">');
  expect(html.indexOf('</tbody>')).toBeLessThan(html.indexOf('<tfoot'));
  expect(html.indexOf('<tfoot')).toBeLessThan(html.indexOf('Total'));
});

test('no pinned rows: no tfoot', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} />);
  expect(html).not.toContain('<tfoot');
});

test('the table scroller carries the table-scroll class (scoped scrollbar track)', () => {
  const html = render(<Table columns={columns} data={data} rowKey={key} />);
  expect(html).toMatch(/class="table-scroll[ "]/);
});
