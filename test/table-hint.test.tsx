import { expect, test } from 'bun:test';
import { render } from 'preact-render-to-string';
import { Table, type TableColumn } from '../src';
import { act, click, mount, useDom } from './dom';

useDom();

const LINK = 'underline decoration-dotted underline-offset-2';

type Row = { a: number; b: number };

const hint = (label: string) => ({ label, content: `${label} means this.` });

const columns: TableColumn<Row>[] = [
  { key: 'a', label: 'alpha', sortable: true, hint: hint('About alpha') },
  { key: 'b', label: 'beta', hint: hint('About beta') },
];

const table = () => (
  <Table
    columns={columns}
    data={[
      { a: 2, b: 1 },
      { a: 1, b: 2 },
    ]}
    rowKey={(r) => String(r.a)}
  />
);

test('a sortable header hint underlines the label, not an extra glyph, and names the tip', () => {
  const html = render(table());
  expect(html).toContain(LINK);
  // One trigger per header: the sort button itself, no second InfoTip button beside it.
  expect(html).not.toContain('aria-label="About alpha"');
  expect(html).toContain('aria-label="alpha: not sorted. Activate to sort."');
  expect(html).toContain('aria-expanded="false"');
  // No dangling aria-controls while the tip is closed.
  expect(html).not.toContain('aria-controls');
});

test('a plain header hint is the label itself and stays a one-button trigger', () => {
  const html = render(table());
  expect(html).toContain('aria-label="About beta"');
});

test('a click on a hinted sortable header still sorts and does not open the tip', async () => {
  const { host, unmount } = mount(table());
  const th = host.querySelector('th');
  const button = th?.querySelector('button') as HTMLElement;
  click(button);
  const first = host.querySelector('tbody tr td');
  expect(th?.getAttribute('aria-sort')).toBe('ascending');
  expect(first?.textContent).toBe('1');
  expect(host.querySelector('.floating-panel')).toBeNull();
  unmount();
});

const linkedColumns: TableColumn<Row>[] = [
  {
    key: 'a',
    label: 'alpha',
    sortable: true,
    hint: { label: 'About alpha', content: <a href="#learn">Learn more</a> },
  },
];

const linkedTable = () => (
  <Table
    columns={linkedColumns}
    data={[
      { a: 2, b: 1 },
      { a: 1, b: 2 },
    ]}
    rowKey={(r) => String(r.a)}
  />
);

const openTip = async (trigger: HTMLElement) => {
  act(() => {
    trigger.dispatchEvent(
      new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }),
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 150));
  });
  return document.querySelector('.floating-panel');
};

test('Enter and Space on a focused hinted sortable header sort while its tip is open', async () => {
  for (const k of ['Enter', ' ']) {
    const { host, unmount } = mount(linkedTable());
    const th = host.querySelector('th') as HTMLElement;
    const button = th.querySelector('button') as HTMLElement;
    button.focus();
    const panel = await openTip(button);
    expect(panel).not.toBeNull();
    // The tip does not take Enter / Space: the header keeps its activation and sorts.
    const down = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    act(() => {
      button.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(false);
    click(button);
    expect(th.getAttribute('aria-sort')).toBe('ascending');
    unmount();
  }
});
