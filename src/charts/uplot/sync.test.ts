import { expect, test } from 'bun:test';
import uPlot from 'uplot';
import { loadUPlot } from './lib';
import { mirrorRange } from './sync';

// Sync runs only below a mount, after the library loaded.
await loadUPlot();

type Fake = { writes: string[]; scales: Record<string, { min: number | null; max: number | null }>; setScale: (k: string, r: { min: number; max: number }) => void };

test('mirroring writes the peers x window and never the source', () => {
  const key = 'theme-test-mirror';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const member = (): Fake => {
    const f: Fake = {
      writes: [],
      scales: { x: { min: null, max: null } },
      setScale(k, r) {
        f.writes.push(`${k}:${r.min}-${r.max}`);
        f.scales[k] = { min: r.min, max: r.max };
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

test('mirroring an identical window writes nothing', () => {
  const key = 'theme-test-mirror-same';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const peer: Fake = { writes: [], scales: { x: { min: 10, max: 20 } }, setScale: (k, r) => peer.writes.push(`${k}:${r.min}-${r.max}`) };
  const src: Fake = { writes: [], scales: { x: { min: 0, max: 1 } }, setScale: () => {} };
  group.push(src, peer);
  try {
    mirrorRange(key, src as unknown as uPlot, 10, 20);
    expect(peer.writes).toEqual([]);
  } finally {
    group.length = 0;
  }
});
