import { describe, expect, test } from 'bun:test';
import { assetSlot } from './colors';

describe('assetSlot', () => {
  test('an unknown symbol never lands on a major asset slot', () => {
    const major = new Set(['USDC', 'USDT', 'MON', 'WMON', 'ETH', 'BTC', 'EURC', 'BNB'].map(assetSlot));
    for (const s of ['FOO', 'BAR', 'PEPE', 'SHMON', 'APRMON', 'GMON', 'LINK', 'SOL'])
      expect(major.has(assetSlot(s))).toBe(false);
  });
  test('is case and space insensitive', () => {
    expect(assetSlot(' usdc ')).toBe(assetSlot('USDC'));
  });
});
