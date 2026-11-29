import { expect, test } from 'bun:test';
import { withAlpha } from './marks';

test('withAlpha appends one clamped alpha byte', () => {
  expect(withAlpha('#ff8800', 0.32)).toBe('#ff880052');
  expect(withAlpha('#ff8800cc', 2)).toBe('#ff8800ff');
  expect(withAlpha('#ff8800', -1)).toBe('#ff880000');
});
