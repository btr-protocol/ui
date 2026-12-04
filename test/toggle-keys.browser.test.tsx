// `toggleHandlers` keyboard spec in real Chromium (playwright-core): whether a prevented keydown suppresses the
// button's own click is the browser's call, not a DOM shim's. Needs Chromium (`bunx playwright install chromium`, or
// CHROMIUM_PATH): without one every test here fails with that instruction.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const cache = join(root, 'node_modules/.cache/toggle-browser');

function chromium(): string | undefined {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  for (const base of [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright')]) {
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
      for (const sub of readdirSync(join(base, d))) {
        const bin = join(base, d, sub, 'chrome-headless-shell');
        if (existsSync(bin)) return bin;
      }
    }
  }
}

let launching: Promise<import('playwright-core').Browser> | undefined;
async function setup() {
  const exe = chromium();
  if (!exe) throw new Error('no Chromium: bunx playwright install chromium (or set CHROMIUM_PATH)');
  mkdirSync(cache, { recursive: true });
  const built = await Bun.build({ entrypoints: [join(root, 'test/fixtures/toggle-page.tsx')], outdir: cache, naming: 'page.js', format: 'iife', target: 'browser' });
  if (!built.success) throw new Error(built.logs.join('\n'));
  writeFileSync(join(cache, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"></head><body><script src="page.js"></script></body></html>');
  const { chromium: pw } = await import('playwright-core');
  return pw.launch({ executablePath: exe });
}
beforeAll(async () => {
  launching = setup();
  await launching;
}, 120000);
afterAll(async () => {
  await (await launching?.catch(() => undefined))?.close().catch(() => {});
}, 40000);

async function run(keys: (k: import('playwright-core').Keyboard) => Promise<void>): Promise<string[]> {
  const ctx = await (await launching!).newContext({ serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    await page.goto(`file://${join(cache, 'index.html')}`);
    await page.focus('#t');
    await keys(page.keyboard);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
    return await page.evaluate(() => (window as unknown as { log: string[] }).log.slice());
  } finally {
    await ctx.close();
  }
}

test('Alt+Enter and Alt+Space solo once in the keydown; the browser fires no click after', async () => {
  expect(await run((k) => k.press('Alt+Enter'))).toEqual(['toggle:a:true']);
  expect(await run((k) => k.press('Alt+Space'))).toEqual(['toggle:a:true']);
});

test('a held Alt+Enter toggles once: its repeats are prevented and ignored', async () => {
  const log = await run(async (k) => {
    await k.down('Alt');
    await k.down('Enter');
    await k.down('Enter');
    await k.down('Enter');
    await k.up('Enter');
    await k.up('Alt');
  });
  expect(log).toEqual(['toggle:a:true']);
});

test('plain Enter / Space reach the button as one click each (a plain toggle)', async () => {
  expect(await run((k) => k.press('Enter'))).toEqual(['click:false', 'toggle:a:false']);
  expect(await run((k) => k.press('Space'))).toEqual(['click:false', 'toggle:a:false']);
});
