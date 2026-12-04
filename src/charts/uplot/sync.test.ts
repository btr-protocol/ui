import { expect, test } from 'bun:test';
import uPlot from 'uplot';
import { createRangeGate } from './interact';
import { mirrorRange } from './sync';

type Fake = { name: string; writes: number; gate: ReturnType<typeof createRangeGate>; setScale: (k: string, r: { min: number; max: number }) => void };

test('mirroring a window to peers never re-emits from the peers', () => {
  const key = 'theme-test-mirror';
  const emitted: string[] = [];
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const member = (name: string): Fake => {
    const f: Fake = {
      name,
      writes: 0,
      gate: createRangeGate((min, max) => emitted.push(`${name}:${min}-${max}`)),
      // Stands in for a plot's setScale hook: the gate sees every x write, as a real plot's range listener would.
      setScale(_k, r) {
        f.writes++;
        f.gate.user(r.min, r.max);
      },
    };
    return f;
  };
  const [src, a, b] = [member('src'), member('a'), member('b')];
  group.push(src, a, b);
  try {
    src.gate.user(10, 20);
    expect(emitted).toEqual(['src:10-20']);

    mirrorRange(key, src as unknown as uPlot, 10, 20);
    expect(a.writes).toBe(1);
    expect(b.writes).toBe(1);
    expect(src.writes).toBe(0);
    expect(emitted).toEqual(['src:10-20']);
  } finally {
    group.length = 0;
  }
});
