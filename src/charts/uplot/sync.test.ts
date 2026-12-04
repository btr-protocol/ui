import { expect, test } from 'bun:test';
import uPlot from 'uplot';
import { mirrorRange } from './sync';

type Fake = { writes: string[]; setScale: (k: string, r: { min: number; max: number }) => void };

test('mirroring writes the peers x window and never the source', () => {
  const key = 'theme-test-mirror';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const member = (): Fake => {
    const f: Fake = {
      writes: [],
      setScale(k, r) {
        f.writes.push(`${k}:${r.min}-${r.max}`);
      },
    };
    return f;
  };
  const [src, a, b] = [member(), member(), member()];
  group.push(src, a, b);
  try {
    mirrorRange(key, src as unknown as uPlot, 10, 20);
    expect(src.writes).toEqual([]);
    expect(a.writes).toEqual(['x:10-20']);
    expect(b.writes).toEqual(['x:10-20']);
  } finally {
    group.length = 0;
  }
});
