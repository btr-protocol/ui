import { expect, test } from 'bun:test';
import { render } from 'preact-render-to-string';
import { Table } from '../src';
import { useDom } from './dom';

useDom();

const data = [{ k: 'a' }, { k: 'b' }];
const columns = [{ key: 'k', label: 'K' }];
const rowsOf = (html: string) => html.slice(html.indexOf('<tbody>')).split('<tr ').slice(1);

test('onRowClick rows are tab stops with a pointer; a row `clickable` rejects is neither', () => {
  const html = render(<Table columns={columns} data={data} rowKey={(r) => r.k} searchable={false} onRowClick={() => {}} clickable={(r) => r.k === 'a'} pinned={[{ k: 'a' }]} />);
  const [a, b] = rowsOf(html);
  expect(a).toContain('tabindex="0"');
  expect(a).toContain('cursor-pointer');
  expect(b).not.toContain('tabindex');
  expect(b).not.toContain('cursor-pointer');
  expect(html.slice(0, html.indexOf('<tbody>'))).toContain('tabindex="0"'); // pinned rows follow the same predicate
});

test('no onRowClick: plain rows stay out of the tab order', () => {
  expect(render(<Table columns={columns} data={data} rowKey={(r) => r.k} searchable={false} />)).not.toContain('tabindex');
});
