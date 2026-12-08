import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ExportPick, ScalePick, SCALE_OPTIONS } from '../src/charts/ChartTools';
import { Button } from '../src/ui/Button';
import { Dropdown } from '../src/ui/Select';
import { ExpandCell, InHeader, InModal, TOOLBAR_CELL } from '../src/ui/toolbar';
import { SearchInput } from '../src/ui/SearchInput';
import { click, mount, until, useDom } from './dom';

useDom();

const items = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
const cells = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('button.toolbar-btn, a.toolbar-btn')];

test('Dropdown: label is the accessible name', () => {
  const { host, unmount } = mount(<Dropdown label="Timeframe" value="a" onChange={() => {}} items={items} />);
  expect(host.querySelector('button[aria-label="Timeframe"]')).not.toBeNull();
  unmount();
});

test('Dropdown: toolbar is a cell, form is a Button', () => {
  const t = mount(<Dropdown variant="toolbar" label="Scale" value="a" onChange={() => {}} items={items} />);
  const cell = t.host.querySelector('button')!;
  expect(cell.className).toContain(TOOLBAR_CELL.split(' ')[0]!);
  expect(cell.textContent).toBe('Alpha');
  t.unmount();
  const f = mount(<Dropdown label="Scale" value="a" onChange={() => {}} items={items} />);
  expect(f.host.querySelector('button')!.className).not.toContain('toolbar-btn');
  f.unmount();
});

test('Dropdown: a toolbar cell lights while open', () => {
  const { host, unmount } = mount(<Dropdown variant="toolbar" label="Scale" value="a" onChange={() => {}} items={items} />);
  const trigger = () => host.querySelector('button')!;
  expect(trigger().className).not.toContain('toolbar-btn-active');
  click(trigger());
  expect(trigger().className).toContain('toolbar-btn-active');
  unmount();
});

test('Dropdown: phone sheet is titled by label, routed', async () => {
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

test('Dropdown: group heading and row tooltip', () => {
  const { host, unmount } = mount(
    <Dropdown label="X" value="a" onChange={() => {}} items={[{ value: 'a', label: 'A', tooltip: 'why' }, { value: 'b', label: 'B', group: 'Core' }]} />,
  );
  click(host.querySelector('button')!);
  expect(document.body.textContent).toContain('Core');
  expect(document.body.textContent).toContain('B');
  unmount();
});

test('Toolbar cells share one size: scale, export, expand', () => {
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
  expect(SCALE_OPTIONS.map((o) => o.label)).toEqual(['Linear', 'Log', '% change']);
  expect(SCALE_OPTIONS[2]!.tooltip).toBe('Change from the first visible bar');
  unmount();
});

test('Header Button takes the toolbar cell', () => {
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

test('SearchInput: no clear cross inside a modal', () => {
  const plain = mount(<SearchInput variant="header" value="eth" onChange={() => {}} />);
  expect(plain.host.querySelector('button[aria-label="Clear search"]')).not.toBeNull();
  plain.unmount();
  const modal = mount(
    <InModal.Provider value>
      <SearchInput variant="bare" value="eth" onChange={() => {}} />
    </InModal.Provider>,
  );
  expect(modal.host.querySelector('button[aria-label="Clear search"]')).toBeNull();
  modal.unmount();
});

test('Header search: same h-8 box as the cells', () => {
  const { host, unmount } = mount(<SearchInput variant="header" value="" onChange={() => {}} />);
  const box = host.querySelector('[role=search]')!.className;
  expect(box).toContain('h-8');
  expect(box).toContain('items-center');
  expect(box).toContain('touch:min-h-[var(--ctl-m)]');
  unmount();
  // The cell height lives in the preset; one definition, and no second toolbar class left.
  const preset = readFileSync(new URL('../src/styles/tailwind.preset.js', import.meta.url), 'utf8');
  expect(preset).toMatch(/'\.toolbar-btn': \{\s*height: '2rem'/);
  expect(preset).not.toContain('.toolbar-item');
});

test('Action row: Button in a modal footer is not a cell', () => {
  const { host, unmount } = mount(<Button>Go</Button>);
  expect(host.querySelector('button')!.className).not.toContain('toolbar-btn');
  unmount();
});
