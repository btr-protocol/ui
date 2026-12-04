import { afterEach, beforeEach, expect, test } from 'bun:test';
import uPlot from 'uplot';
import { loadUPlot } from './lib';
import { dropMirror, groupFrame, mirrorRange } from './sync';

// Sync runs only below a mount, after the library loaded.
await loadUPlot();

type Fake = { writes: string[]; scales: Record<string, { min: number | null; max: number | null }>; setScale: (k: string, r: { min: number; max: number }) => void };

let frames: (() => void)[] = [];
const realRaf = globalThis.requestAnimationFrame;
const realCaf = globalThis.cancelAnimationFrame;
beforeEach(() => {
  frames = [];
  globalThis.requestAnimationFrame = ((cb: () => void) => frames.push(cb)) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
});
afterEach(() => {
  globalThis.requestAnimationFrame = realRaf;
  globalThis.cancelAnimationFrame = realCaf;
});
const flush = () => {
  const run = frames;
  frames = [];
  for (const f of run) f();
};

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

test('mirroring writes the peers x window at the next frame and never the source', () => {
  const key = 'theme-test-mirror';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const [src, a, b] = [member(), member(), member()];
  group.push(src, a, b);
  try {
    mirrorRange(key, src as unknown as uPlot, 10, 20);
    expect(a.writes).toEqual([]);
    flush();
    expect(src.writes).toEqual([]);
    expect(a.writes).toEqual(['x:10-20']);
    expect(b.writes).toEqual(['x:10-20']);
  } finally {
    group.length = 0;
  }
});

test('every range of one frame collapses into one write per peer, the latest wins', () => {
  const key = 'theme-test-mirror-batch';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const [src, a] = [member(), member()];
  group.push(src, a);
  try {
    for (let i = 0; i < 5; i++) mirrorRange(key, src as unknown as uPlot, i, 20);
    expect(frames.length).toBe(1);
    flush();
    expect(a.writes).toEqual(['x:4-20']);
  } finally {
    group.length = 0;
  }
});

test('a dropped mirror writes nothing', () => {
  const key = 'theme-test-mirror-drop';
  const group = uPlot.sync(key).plots as unknown as Fake[];
  const [src, a] = [member(), member()];
  group.push(src, a);
  try {
    mirrorRange(key, src as unknown as uPlot, 1, 2);
    dropMirror(key);
    flush();
    expect(a.writes).toEqual([]);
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
    flush();
    expect(peer.writes).toEqual([]);
  } finally {
    group.length = 0;
  }
});

test('one frame per group: a task queued twice runs once, one queued during the flush runs in it', () => {
  const ran: string[] = [];
  const a = () => ran.push('a');
  const b = () => {
    ran.push('b');
    groupFrame('g', a);
  };
  groupFrame('g', a);
  groupFrame('g', a);
  groupFrame('g', b);
  groupFrame('other', () => ran.push('o'));
  expect(frames.length).toBe(2);
  flush();
  expect(ran).toEqual(['a', 'b', 'a', 'o']);
  expect(frames.length).toBe(0);
});

test('a throwing task is reported once and never stalls the group', () => {
  const ran: string[] = [];
  const errs: unknown[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => void errs.push(a);
  try {
    const bad = () => {
      ran.push('bad');
      throw new Error('boom');
    };
    const good = () => ran.push('good');
    groupFrame('g-throw', bad);
    groupFrame('g-throw', good);
    flush();
    expect(ran).toEqual(['bad', 'good']);
    groupFrame('g-throw', bad);
    groupFrame('g-throw', good);
    expect(frames.length).toBe(1);
    flush();
    expect(ran).toEqual(['bad', 'good', 'bad', 'good']);
    expect(errs.length).toBe(1);
  } finally {
    console.error = realError;
  }
});
