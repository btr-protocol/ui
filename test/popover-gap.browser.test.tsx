// Measured gap in real Chromium (playwright-core): an InfoTip glyph inside a stretching HeaderBar row opens its panel
// POPOVER_GAP below the glyph, and a plain Tooltip in the same row keeps the row's stretch (the scope is the InfoTip only).
// Needs Chromium (`bunx playwright install chromium`, or CHROMIUM_PATH).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { POPOVER_GAP } from '../src/lib/positioning';

const root = join(import.meta.dir, '..');
const cache = join(root, 'node_modules/.cache/popover-gap-browser');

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

type Page = import('playwright-core').Page;
let browser: import('playwright-core').Browser;
let launching: Promise<import('playwright-core').Browser> | undefined;
async function setup() {
  const exe = chromium();
  if (!exe) throw new Error('no Chromium: bunx playwright install chromium (or set CHROMIUM_PATH)');
  mkdirSync(cache, { recursive: true });
  const built = await Bun.build({ entrypoints: [join(root, 'test/fixtures/popover-gap-page.tsx')], outdir: cache, naming: 'page.js', format: 'iife', target: 'browser', define: { 'import.meta.url': JSON.stringify(`file://${root}/src/lib/assets.ts`) } });
  if (!built.success) throw new Error(built.logs.join('\n'));
  writeFileSync(join(cache, 'in.css'), `@import "${join(root, 'src/styles/index.css')}";`);
  writeFileSync(join(cache, 'tw.config.js'), `import preset from '${join(root, 'src/styles/tailwind.preset.js')}'; export default { presets: [preset], content: ['${root}/src/**/*.{ts,tsx}', '${root}/test/fixtures/popover-gap-page.tsx'] };`);
  const tw = Bun.spawnSync([join(root, 'node_modules/.bin/tailwindcss'), '-c', join(cache, 'tw.config.js'), '-i', join(cache, 'in.css'), '-o', join(cache, 'page.css')], { stderr: 'pipe' });
  if (tw.exitCode) throw new Error(tw.stderr.toString());
  writeFileSync(join(cache, 'index.html'), '<!doctype html><html class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="page.css"></head><body><script src="page.js"></script></body></html>');
  const { chromium: pw } = await import('playwright-core');
  return pw.launch({ executablePath: exe });
}
beforeAll(async () => {
  launching = setup();
  browser = await launching;
}, 120000);
afterAll(async () => {
  await (await launching?.catch(() => undefined))?.close().catch(() => {});
}, 40000);

async function open(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.goto(`file://${join(cache, 'index.html')}`);
  await page.waitForSelector('#page');
  return page;
}

// Rects of the glyph (the InfoTip button), its wrapper (the measured anchor), the row, and the open panel, once the panel's entry animation has ended.
async function measure(page: Page, sel: string) {
  await page.click(sel);
  await page.waitForSelector('.floating-panel');
  await page.waitForFunction(() => document.querySelector('.floating-panel')!.getAnimations().every((a) => a.playState === 'finished' || a.playState === 'idle'));
  return page.evaluate((s) => {
    const btn = document.querySelector<HTMLElement>(s)!;
    const wrap = btn.parentElement!;
    const row = wrap.parentElement!;
    const panel = document.querySelector<HTMLElement>('.floating-panel')!;
    const r = (e: Element) => e.getBoundingClientRect();
    return {
      gap: r(panel).top - r(btn).bottom,
      glyphGap: r(panel).top - r(btn.querySelector('svg')!).bottom,
      wrapH: r(wrap).height,
      btnH: r(btn).height,
      rowH: r(row).height,
    };
  }, sel);
}

test('InfoTip gap is POPOVER_GAP', async () => {
  const page = await open();
  const m = await measure(page, 'button[aria-label="About metric views"]');
  // The wrapper is the glyph's box, not the row's height: the gap is measured from the glyph.
  expect(Math.abs(m.wrapH - m.btnH)).toBeLessThan(0.5);
  expect(m.rowH).toBeGreaterThan(m.btnH);
  expect(Math.abs(m.gap - POPOVER_GAP)).toBeLessThan(0.5);
  await page.close();
});

test('Tooltip keeps row stretch', async () => {
  const page = await open();
  const m = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('button[aria-label="Plain"]')!.parentElement!;
    const r = (e: Element) => e.getBoundingClientRect().height;
    return { wrapH: r(wrap), metaH: r(wrap.parentElement!) };
  });
  // Only the InfoTip anchor is content-sized: the plain Tooltip wrapper still takes the meta row's height.
  expect(Math.abs(m.wrapH - m.metaH)).toBeLessThan(0.5);
  await page.close();
});
