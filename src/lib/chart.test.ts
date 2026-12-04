import { expect, test } from 'bun:test';
import { tickMarkFormatter, timeLabel } from './chart';

test('tick labels are UTC: year, month, day, clock', () => {
  const t = Date.UTC(2026, 10, 6, 12, 17) / 1000;
  expect(tickMarkFormatter(t, 0)).toBe('2026');
  expect(tickMarkFormatter(t, 1)).toBe('Nov');
  expect(tickMarkFormatter(t, 2)).toBe('Nov 6');
  expect(tickMarkFormatter(t, 3)).toBe('12:17');
});

test('crosshair label is date and clock', () => {
  expect(timeLabel(Date.UTC(2026, 10, 6, 12, 17) / 1000)).toBe('Nov 6, 12:17');
});

test('cached formatters keep answering per locale and per call', () => {
  const t = Date.UTC(2026, 10, 6, 12, 17) / 1000;
  for (let i = 0; i < 3; i++) expect(tickMarkFormatter(t, 3)).toBe('12:17');
  expect(tickMarkFormatter(t, 2, 'de-DE')).not.toBe('Nov 6');
  expect(tickMarkFormatter(t, 2)).toBe('Nov 6');
});
