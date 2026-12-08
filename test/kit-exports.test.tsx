import { expect, test } from 'bun:test';
import * as charts from '../src/charts';
import { PickerTrigger } from '../src';
import { click, mount, useDom } from './dom';

useDom();

test('charts: the chart tools and readout are public', () => {
  expect(typeof charts.ScalePick).toBe('function');
  expect(typeof charts.ExportPick).toBe('function');
  expect(typeof charts.ChartReadout).toBe('function');
  expect(typeof charts.readoutRows).toBe('function');
  expect(charts.SCALE_OPTIONS.map((o) => o.value)).toEqual([0, 1, 2]);
});

test('PickerTrigger: a plain button that opens the caller\'s own modal', () => {
  let opened = 0;
  const { host, unmount } = mount(
    <PickerTrigger ariaLabel="Scope: Europe" active onClick={() => opened++}>
      Europe
    </PickerTrigger>,
  );
  const b = host.querySelector('button')!;
  expect(b.getAttribute('aria-haspopup')).toBe('dialog');
  expect(b.hasAttribute('aria-expanded')).toBe(false);
  expect(b.getAttribute('aria-label')).toBe('Scope: Europe');
  click(b);
  expect(opened).toBe(1);
  // No SelectionModal is wired: the trigger opens nothing of its own.
  expect(document.querySelector('[role=dialog]')).toBeNull();
  unmount();
});
