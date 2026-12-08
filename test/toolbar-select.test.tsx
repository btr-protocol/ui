import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ExportPick, ScalePick, SCALE_OPTIONS } from '../src/charts/ChartTools';
import { BaseModal } from '../src/ui/BaseModal';
import { Button } from '../src/ui/Button';
import { InfoTip } from '../src/ui/InfoBox';
import { Dropdown } from '../src/ui/Select';
import { HeaderBar } from '../src/ui/Panel';
import { ExpandCell, InHeader, TOOLBAR_CELL, TOOLBAR_ICON } from '../src/ui/toolbar';
import { SearchInput } from '../src/ui/SearchInput';
import { act, click, key, mount, until, useDom } from './dom';

useDom();

const items = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
const cells = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('button.toolbar-btn, a.toolbar-btn')];
const clearButtons = (root: ParentNode) => root.querySelectorAll('button[aria-label="Clear search"]');

test('Name: label and value', () => {
  const { host, unmount } = mount(<Dropdown label="Timeframe" value="a" onChange={() => {}} items={items} />);
  expect(host.querySelector('button[aria-label="Timeframe: Alpha"]')).not.toBeNull();
  unmount();
});

test('Dropdown: cell or button', () => {
  const t = mount(<Dropdown variant="toolbar" label="Scale" value="a" onChange={() => {}} items={items} />);
  const cell = t.host.querySelector('button')!;
  expect(cell.className).toContain(TOOLBAR_CELL.split(' ')[0]!);
  expect(cell.textContent).toBe('Alpha');
  t.unmount();
  const f = mount(<Dropdown label="Scale" value="a" onChange={() => {}} items={items} />);
  expect(f.host.querySelector('button')!.className).not.toContain('toolbar-btn');
  f.unmount();
});

test('Toolbar cell lights when open', () => {
  const { host, unmount } = mount(<Dropdown variant="toolbar" label="Scale" value="a" onChange={() => {}} items={items} />);
  const trigger = () => host.querySelector('button')!;
  expect(trigger().className).not.toContain('toolbar-btn-active');
  click(trigger());
  expect(trigger().className).toContain('toolbar-btn-active');
  unmount();
});

test('Sheet titled by label, routed', async () => {
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: q.includes('639'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  try {
    const { host, unmount } = mount(
      <Dropdown label="Timeframe" routeKey="dd-tf" info={<span>glossary</span>} value="a" onChange={() => {}} items={items} />,
    );
    click(host.querySelector('button')!);
    await until(() => !!document.querySelector('[role=dialog]'));
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.querySelector('h2')!.textContent).toBe('Timeframe');
    expect(dialog.textContent).toContain('glossary');
    unmount();
  } finally {
    window.matchMedia = real;
  }
});

test('ExportPick: no rows, no download in any format', async () => {
  const real = URL.createObjectURL;
  let downloads = 0;
  URL.createObjectURL = () => (downloads++, 'blob:x');
  try {
    // Keyboard, one ArrowDown from no highlight is the first row (CSV).
    const pick = async (hasRows: boolean) => {
      const { host, unmount } = mount(<ExportPick filename="x" csv={() => 'a\n'} json={() => '[]'} canvases={() => []} hasRows={() => hasRows} />);
      click(host.querySelector('button')!);
      await act(() => new Promise<void>((r) => setTimeout(r, 0)));
      key(document, 'ArrowDown');
      key(document, 'Enter');
      unmount();
    };
    await pick(false);
    expect(downloads).toBe(0);
    await pick(true);
    expect(downloads).toBe(1);
  } finally {
    URL.createObjectURL = real;
  }
});

test('Toolbar cells share one size', () => {
  const { host, unmount } = mount(
    <div>
      <ScalePick value={0} onChange={() => {}} />
      <ExportPick filename="x" csv={() => ''} json={() => '{}'} canvases={() => []} />
      <ExpandCell label="Expand" onClick={() => {}} />
    </div>,
  );
  const all = cells(host);
  expect(all.length).toBe(3);
  for (const el of all) expect(el.className).toContain('toolbar-btn gap-1 text-xs leading-4');
  expect(all[0]!.textContent).toBe('Linear');
  // The export menu's trigger is only its icon: named by its label, with no value to announce.
  expect(host.querySelector('button[aria-label="Export"]')).not.toBeNull();
  expect(host.querySelector('button[aria-label="Price scale: Linear"]')).not.toBeNull();
  expect(SCALE_OPTIONS.map((o) => o.label)).toEqual(['Linear', 'Log', '% change']);
  expect(SCALE_OPTIONS[2]!.tooltip).toBe('Change from the first visible bar');
  unmount();
});

test('Header Button is a cell', () => {
  const { host, unmount } = mount(
    <InHeader.Provider value>
      <Button size="sm">Aggregated</Button>
    </InHeader.Provider>,
  );
  const cls = host.querySelector('button')!.className;
  expect(cls).toContain('toolbar-btn');
  expect(cls).not.toContain('h-[var(--ctl-m)]');
  expect(cls).not.toContain('text-sm');
  unmount();
});

test('Modal in HeaderBar: not cells', async () => {
  // The modal portals out of the HeaderBar's actions, which read InHeader: its body and footer must not.
  const { unmount } = mount(
    <HeaderBar
      title="Table"
      actions={
        <BaseModal isOpen onClose={() => {}} title="Pick" footer={<Button>Apply</Button>}>
          <Button>Body</Button>
        </BaseModal>
      }
    />,
  );
  await until(() => !!document.querySelector('[role=dialog]'));
  const buttons = [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].filter((b) => /^(Body|Apply)$/.test(b.textContent ?? ''));
  expect(buttons.map((b) => b.textContent)).toEqual(['Body', 'Apply']);
  for (const b of buttons) expect(b.className).not.toContain('toolbar-btn');
  unmount();
});

test('ScalePick: keys pick a scale', async () => {
  const picked: number[] = [];
  const { host, unmount } = mount(<ScalePick value={0} onChange={(m) => picked.push(m)} />);
  try {
    click(host.querySelector('button')!);
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    key(document, 'ArrowDown');
    key(document, 'ArrowDown');
    key(document, 'Enter'); // two presses from no highlight: Linear, then Log
    expect(picked).toEqual([1]);
  } finally {
    unmount();
  }
});

test('Clear cross: header only', async () => {
  const header = mount(<SearchInput variant="header" value="eth" onChange={() => {}} />);
  expect(clearButtons(header.host).length).toBe(1);
  header.unmount();

  // A search in a modal body keeps its clear cross; only the modal header search drops it.
  const modal = mount(
    <BaseModal isOpen onClose={() => {}} title="Pick" headerType="input" searchValue="eth" onSearchChange={() => {}}>
      <SearchInput variant="bare" value="eth" onChange={() => {}} />
    </BaseModal>,
  );
  await until(() => !!document.querySelector('[role=dialog]'));
  const dialog = document.querySelector('[role=dialog]')!;
  expect(clearButtons(dialog).length).toBe(1);
  modal.unmount();
});

test('Header search: same box', () => {
  const { host, unmount } = mount(<SearchInput variant="header" value="" onChange={() => {}} />);
  const box = host.querySelector('[role=search]')!.className;
  expect(box).toContain('h-[var(--ctl-m)]');
  expect(box).toContain('items-center');
  unmount();
  // The cell height lives in the preset (`--ctl-m`); one definition, and no second toolbar class left.
  const preset = readFileSync(new URL('../src/styles/tailwind.preset.js', import.meta.url), 'utf8');
  expect(preset).toMatch(/'\.toolbar-btn': \{\s*height: 'var\(--ctl-m\)'/);
  expect(preset).not.toContain('.toolbar-item');
});

test('Dropdown: arrows, Enter, Esc', async () => {
  const picked: string[] = [];
  const list = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }, { value: 'c', label: 'C' }];
  const { host, unmount } = mount(<Dropdown label="Pick" value="a" onChange={(v) => picked.push(v as string)} items={list} />);
  const trg = host.querySelector<HTMLElement>('button')!;
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
  try {
    // The keydown listener is attached by the open effect: let effects flush before the first key.
    trg.focus();
    click(trg);
    await settle();
    key(document, 'ArrowDown');
    key(document, 'Enter');
    expect(picked).toEqual(['a']);
    // Reopen: two presses skip the disabled row B and land on C; ArrowDown clamps at the last row.
    click(trg);
    await settle();
    key(document, 'ArrowDown');
    key(document, 'ArrowDown');
    key(document, 'ArrowDown');
    key(document, 'Enter');
    expect(picked).toEqual(['a', 'c']);
    // Escape closes without selecting, and returns focus to the trigger.
    click(trg);
    await settle();
    key(document, 'Escape');
    expect(document.querySelector('[data-dropdown-id]')).toBeNull();
    expect(document.activeElement).toBe(trg);
    expect(picked).toEqual(['a', 'c']);
  } finally {
    unmount();
  }
});

test('Panel pulled on screen', async () => {
  // happy-dom has no layout: stub the trigger's box and a wide panel to exercise the viewport clamp.
  const realRect = Element.prototype.getBoundingClientRect;
  const realWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  Element.prototype.getBoundingClientRect = function () {
    return { left: 900, right: 1000, top: 0, bottom: 20, width: 100, height: 20, x: 900, y: 0, toJSON() {} } as DOMRect;
  };
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 300 });
  try {
    const { host, unmount } = mount(<Dropdown label="Pick" value="a" onChange={() => {}} items={items} />);
    click(host.querySelector('button')!);
    const panel = () => document.querySelector<HTMLElement>('[data-dropdown-id]');
    await until(() => panel()?.style.left === `${window.innerWidth - 8 - 300}px`);
    expect(panel()!.style.left).toBe(`${window.innerWidth - 8 - 300}px`);
    unmount();
  } finally {
    Element.prototype.getBoundingClientRect = realRect;
    if (realWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', realWidth);
  }
});

test('Dropdown: glossary placement', () => {
  const real = window.matchMedia;
  const media = (matches: boolean) => ((q: string) => ({ matches, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const term = <InfoTip label="About timeframe" content={<span>glossary</span>} />;
  const glyph = (root: ParentNode) => root.querySelector<HTMLElement>('button[aria-label="About timeframe"]');
  try {
    window.matchMedia = media(false);
    // The ⓘ is a sibling of the trigger, never nested inside a <button>; clicking it leaves the list closed.
    const d = mount(<Dropdown label="Timeframe" info={term} value="a" onChange={() => {}} items={items} />);
    expect(d.host.querySelectorAll('button button').length).toBe(0);
    expect(glyph(d.host)).not.toBeNull();
    click(glyph(d.host)!);
    expect(document.querySelector('[data-dropdown-id]')).toBeNull();
    d.unmount();
    const t = mount(<Dropdown variant="toolbar" label="Timeframe" info={term} value="a" onChange={() => {}} items={items} />);
    expect(t.host.querySelectorAll('button button').length).toBe(0);
    expect(glyph(t.host)).not.toBeNull();
    t.unmount();
    // A custom trigger is role=button: the ⓘ follows the wrapper as a sibling.
    const c = mount(<Dropdown label="Export" trigger={<span>icon</span>} info={term} value="" onChange={() => {}} items={items} />);
    expect(c.host.querySelector('[role=button] button')).toBeNull();
    expect(glyph(c.host)).not.toBeNull();
    c.unmount();
    // A phone keeps the ⓘ in the sheet header, not on the trigger.
    window.matchMedia = media(true);
    const p = mount(<Dropdown label="Timeframe" info={term} value="a" onChange={() => {}} items={items} />);
    expect(glyph(p.host)).toBeNull();
    click(p.host.querySelector('button')!);
    expect(glyph(document.querySelector('[role=dialog]')!)).not.toBeNull();
    p.unmount();
  } finally {
    window.matchMedia = real;
  }
});

test('Icon-only cells: export trigger and expand cell share the TOOLBAR_ICON square', () => {
  const { host, unmount } = mount(
    <div>
      <ExportPick filename="x" csv={() => ''} json={() => '{}'} canvases={() => []} />
      <ExpandCell label="Full size" onClick={() => {}} />
    </div>,
  );
  const exp = host.querySelector<HTMLElement>('button[aria-label="Export"]')!;
  const full = host.querySelector<HTMLElement>('button[aria-label="Full size"]')!;
  for (const el of [exp, full]) expect(el.className).toContain(TOOLBAR_ICON);
  // No caret or label padding on the icon cells: the square is the only size they take.
  expect(exp.textContent).toBe('');
  unmount();
});
