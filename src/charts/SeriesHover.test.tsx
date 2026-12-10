import { describe, expect, test } from 'bun:test';
import { useRef } from 'preact/hooks';
import { act, mount, useDom } from '../../test/dom';
import { Table } from '../ui/Table';
import { HoverValue, SeriesHover, SeriesToggle, createSeriesLink, hoverTimeSignal, markRows, useLinkedRows, useSeriesLink } from './SeriesHover';

useDom();

describe('series link store', () => {
  test('set and clear by source: a late plot leave never erases a newer row hover', () => {
    const l = createSeriesLink();
    l.set({ key: 'a' }, 'plot');
    expect(l.hover.value?.key).toBe('a');
    l.set({ key: 'b' }, 'row');
    l.set(null, 'plot');
    expect(l.hover.value).toMatchObject({ key: 'b', source: 'row' });
    l.set(null, 'row');
    expect(l.hover.value).toBeNull();
  });

  test('pointer wins over focus, focus over touch; a touch re-tap clears', () => {
    const l = createSeriesLink();
    l.set({ key: 't' }, 'row', 'touch');
    expect(l.hover.value?.key).toBe('t');
    l.set({ key: 't' }, 'row', 'touch');
    expect(l.hover.value).toBeNull();
    l.set({ key: 'f' }, 'row', 'focus');
    l.set({ key: 'p' }, 'plot');
    expect(l.hover.value?.key).toBe('p');
    l.set(null, 'plot');
    expect(l.hover.value?.key).toBe('f');
  });

  test('subscribers fire only on a change', () => {
    const l = createSeriesLink();
    let n = 0;
    const stop = l.hover.subscribe(() => n++);
    for (let i = 0; i < 10; i++) l.set({ key: 'a', seriesId: 's' }, 'plot');
    l.set({ key: 'b' }, 'plot');
    stop();
    expect(n).toBe(3); // the initial call, a, b
  });

  test('toggle hides and shows; solo shows only one among the drawn, solo again shows all', () => {
    const l = createSeriesLink();
    const drawn = ['a', 'b', 'c'];
    l.toggle('b');
    expect([...l.hidden.value]).toEqual(['b']);
    l.toggle('b');
    expect(l.hidden.value.size).toBe(0);
    l.toggle('a', true, drawn);
    expect([...l.hidden.value].sort()).toEqual(['b', 'c']);
    l.toggle('a', true, drawn);
    expect(l.hidden.value.size).toBe(0);
    l.toggle('c');
    l.showAll();
    expect(l.hidden.value.size).toBe(0);
  });

  test('a solo without drawn uses the chart\'s drawn keys; with none known it only shows the key', () => {
    const l = createSeriesLink();
    l.toggle('a');
    l.toggle('z');
    l.toggle('a', true);
    expect([...l.hidden.value]).toEqual(['z']);
    l.drawn = new Set(['a', 'b', 'c']);
    l.toggle('a', true);
    expect([...l.hidden.value].sort()).toEqual(['b', 'c']);
    l.toggle('a', true);
    expect(l.hidden.value.size).toBe(0);
  });

  test('rowProps carry data-key; focus: false leaves the tab stop to the toggle', () => {
    const l = createSeriesLink();
    expect(l.rowProps('a')).toMatchObject({ 'data-key': 'a', tabIndex: 0 });
    const p = l.rowProps('a', { focus: false });
    expect(p['data-key']).toBe('a');
    expect('tabIndex' in p || 'onFocus' in p).toBe(false);
  });
});

describe('markRows', () => {
  test('emph on the hovered key, dim on the rest, hidden marks; a key this table lacks dims nothing', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p data-key="a"></p><p data-key="b"></p><p data-key="c"></p>';
    const rows = [...root.querySelectorAll('p')];
    markRows(root, { key: 'b', source: 'plot' }, new Set(['c']));
    expect(rows.map((r) => [r.hasAttribute('data-emph'), r.hasAttribute('data-dim'), r.hasAttribute('data-hidden')])).toEqual([
      [false, true, false],
      [true, false, false],
      [false, true, true],
    ]);
    markRows(root, { key: 'zz', source: 'plot' }, new Set());
    expect(rows.some((r) => r.hasAttribute('data-dim') || r.hasAttribute('data-emph') || r.hasAttribute('data-hidden'))).toBe(false);
  });
});

describe('linked table rows (DOM)', () => {
  test('a chart hover marks the rows imperatively: the table never re-renders', () => {
    let renders = 0;
    let link: ReturnType<typeof useSeriesLink> | null = null;
    const Rows = () => {
      renders++;
      link = useSeriesLink();
      const root = useRef<HTMLDivElement>(null);
      useLinkedRows(root);
      return (
        <div ref={root}>
          <Table
            columns={[{ key: 'k', label: 'K', render: (r: { k: string }) => <SeriesToggle seriesKey={r.k} label={r.k} drawn={['a', 'b']}>{r.k}</SeriesToggle> }]}
            data={[{ k: 'a' }, { k: 'b' }]}
            rowKey={(r) => r.k}
            searchable={false}
            rowProps={(r) => link!.rowProps(r.k, { focus: false })}
          />
        </div>
      );
    };
    const { host, unmount } = mount(
      <SeriesHover>
        <Rows />
      </SeriesHover>,
    );
    const tr = (k: string) => host.querySelector(`tr[data-key="${k}"]`)!;
    const before = renders;
    for (let i = 0; i < 20; i++) act(() => link!.set({ key: i % 2 ? 'a' : 'b' }, 'plot'));
    expect(renders).toBe(before);
    expect(tr('a').hasAttribute('data-emph')).toBe(true);
    expect(tr('b').hasAttribute('data-dim')).toBe(true);

    // The toggle: aria-pressed = shown; a click hides and never reaches the row; Alt solos.
    const btn = (k: string) => tr(k).querySelector<HTMLButtonElement>('button[aria-pressed]')!;
    expect(btn('a').getAttribute('aria-pressed')).toBe('true');
    act(() => btn('a').click());
    expect(btn('a').getAttribute('aria-pressed')).toBe('false');
    expect(btn('a').getAttribute('aria-label')).toBe('a: show on chart');
    expect(tr('a').hasAttribute('data-hidden')).toBe(true);
    // Alt-click on the hidden a: only a shown; again: all shown.
    const altClick = () => btn('a').dispatchEvent(new MouseEvent('click', { altKey: true, bubbles: true, cancelable: true }));
    act(() => void altClick());
    expect([...link!.hidden.value]).toEqual(['b']);
    act(() => void altClick());
    expect(link!.hidden.value.size).toBe(0);
    // Alt+Enter / Alt+Space solo in the keydown, prevented (so the browser fires no click after); a plain key is left
    // to the button's own click.
    const key = (k: string, altKey: boolean, repeat = false) => {
      const e = new KeyboardEvent('keydown', { key: k, altKey, repeat, bubbles: true, cancelable: true });
      act(() => void btn('a').dispatchEvent(e));
      return e.defaultPrevented;
    };
    expect(key('Enter', true)).toBe(true);
    expect([...link!.hidden.value]).toEqual(['b']);
    expect(key(' ', true)).toBe(true);
    expect(link!.hidden.value.size).toBe(0);
    // A held Alt+Enter: the repeats are prevented (no click) but never flip solo/all.
    expect(key('Enter', true)).toBe(true);
    expect([...link!.hidden.value]).toEqual(['b']);
    expect(key('Enter', true, true)).toBe(true);
    expect(key(' ', true, true)).toBe(true);
    expect([...link!.hidden.value]).toEqual(['b']);
    expect(key('Enter', true)).toBe(true);
    expect(link!.hidden.value.size).toBe(0);
    expect(key('Enter', false)).toBe(false);
    expect(key('a', true)).toBe(false);
    expect(link!.hidden.value.size).toBe(0);
    // Focus emphasises like a hover.
    act(() => link!.set(null, 'plot'));
    act(() => btn('a').focus());
    expect(link!.hover.value).toMatchObject({ key: 'a', source: 'row' });
    unmount();
  });

  test('HoverValue: only the cell re-renders on a new hover time', () => {
    let outer = 0;
    let cell = 0;
    const Tab = () => {
      outer++;
      return (
        <HoverValue
          syncId="hv-test"
          render={(t) => {
            cell++;
            return <span id="v">{t ?? 'rest'}</span>;
          }}
        />
      );
    };
    const { host, unmount } = mount(<Tab />);
    expect(host.querySelector('#v')!.textContent).toBe('rest');
    for (let i = 1; i <= 5; i++) act(() => void (hoverTimeSignal('hv-test').value = i * 1000));
    expect(host.querySelector('#v')!.textContent).toBe('5000');
    expect(outer).toBe(1);
    expect(cell).toBe(6);
    unmount();
  });
});

describe('Table row clicks', () => {
  test('onRowClick gets the event, on body and pinned rows', () => {
    const seen: string[] = [];
    const { host, unmount } = mount(
      <Table
        columns={[{ key: 'k', label: 'K' }]}
        data={[{ k: 'a' }]}
        pinned={[{ k: 'total' }]}
        rowKey={(r) => r.k}
        searchable={false}
        onRowClick={(r, e) => seen.push(`${r.k}:${e.altKey}`)}
      />,
    );
    // Pinned rows sit in the sticky header group, after the column header row.
    const body = host.querySelector<HTMLElement>('tbody tr')!;
    const pinned = [...host.querySelectorAll<HTMLElement>('thead tr')].at(-1)!;
    expect(body.className).toContain('cursor-pointer');
    act(() => void pinned.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true })));
    act(() => body.click());
    expect(seen).toEqual(['total:true', 'a:false']);
    unmount();
  });
});
