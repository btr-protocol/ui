import { describe, expect, test } from 'bun:test';
import { createRangeGate, quiet } from './interact';

describe('user-range emit gate', () => {
  test('a gesture range is emitted, once per distinct window', () => {
    const seen: string[] = [];
    const gate = createRangeGate((min, max) => seen.push(`${min}-${max}`));
    gate.user(10, 20);
    gate.user(10, 20);
    gate.user(11, 20);
    expect(seen).toEqual(['10-20', '11-20']);
  });

  test('a range written inside quiet (programmatic or mirrored) never emits', () => {
    const seen: string[] = [];
    const gate = createRangeGate((min, max) => seen.push(`${min}-${max}`));
    quiet(() => gate.user(1, 2));
    expect(seen).toEqual([]);
    gate.user(1, 2);
    expect(seen).toEqual(['1-2']);
  });

  test('quiet nests and unwinds even when the write throws', () => {
    const seen: string[] = [];
    const gate = createRangeGate((min, max) => seen.push(`${min}-${max}`));
    expect(() =>
      quiet(() => {
        quiet(() => gate.user(0, 1));
        throw new Error('setScale failed');
      }),
    ).toThrow('setScale failed');
    gate.user(5, 6);
    expect(seen).toEqual(['5-6']);
  });
});
