import { expect, test } from 'bun:test';
import type uPlot from 'uplot';
import { loadUPlot } from './lib';
import { barsPath } from './paths';

test('bars default to 87% of the slot (a 13% gap), and an explicit size passes through', async () => {
  const U = await loadUPlot();
  const real = U.paths.bars!;
  const seen: unknown[] = [];
  U.paths.bars = ((o: { size: [number, number] }) => {
    seen.push(o.size);
    return () => null;
  }) as unknown as typeof real;
  try {
    const u = {} as uPlot;
    barsPath()(u, 1, 0, 1);
    barsPath([0.5, 10])(u, 1, 0, 1);
    expect(seen).toEqual([
      [0.87, 100],
      [0.5, 10],
    ]);
  } finally {
    U.paths.bars = real;
  }
});
