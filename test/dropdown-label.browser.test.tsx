// Dropdown rows in real Chromium (playwright-core): a row's label stays inside the panel and only ellipsizes when it
// is wider than the panel allows, the detail ellipsizes first, and the panel stays inside the viewport at 1440
// (floating list, both opening down and up) and 390 (bottom sheet).
// Needs Chromium (`bunx playwright install chromium`, or CHROMIUM_PATH).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { VIEWPORT_PAD } from '../src/lib/positioning';

const root = join(import.meta.dir, '..');
const cache = join(root, 'node_modules/.cache/dropdown-label-browser');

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
  const entry = join(root, 'test/fixtures/dropdown-label-page.tsx');
  const built = await Bun.build({ entrypoints: [entry], outdir: cache, naming: 'page.js', format: 'iife', target: 'browser', define: { 'import.meta.url': JSON.stringify(`file://${root}/src/lib/assets.ts`) } });
  if (!built.success) throw new Error(built.logs.join('\n'));
  writeFileSync(join(cache, 'in.css'), `@import "${join(root, 'src/styles/index.css')}";`);
  writeFileSync(join(cache, 'tw.config.js'), `import preset from '${join(root, 'src/styles/tailwind.preset.js')}'; export default { presets: [preset], content: ['${root}/src/**/*.{ts,tsx}', '${entry}'] };`);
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

async function open(width: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: width < 640 ? 844 : 900 } });
  await page.goto(`file://${join(cache, 'index.html')}`);
  await page.waitForSelector('#page');
  return page;
}

/** Opens the trigger, then reads the panel: each row label (by its exact text) and its detail, plus the panel and trigger boxes. */
async function openAndMeasure(page: Page, trigger: string, labels: string[]) {
  await page.click(trigger);
  await page.waitForSelector('[data-dropdown-id]');
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-dropdown-id] *')].every((e) => e.getAnimations().every((a) => a.playState === 'finished' || a.playState === 'idle')));
  return page.evaluate(
    ({ names, trigger }) => {
      const panel = document.querySelector<HTMLElement>('[data-dropdown-id]')!;
      const spans = [...panel.querySelectorAll<HTMLElement>('span')];
      const r = panel.getBoundingClientRect();
      const t = document.querySelector<HTMLElement>(trigger)!.getBoundingClientRect();
      const rows = names.map((text) => {
        const label = spans.find((s) => s.textContent === text)!;
        const lr = label.getBoundingClientRect();
        const detail = [...label.parentElement!.children].find((c) => c !== label && c.tagName === 'SPAN' && c.textContent) as HTMLElement | undefined;
        return {
          text,
          labelInPanel: lr.left >= r.left - 0.5 && lr.right <= r.right + 0.5,
          labelEllipsized: label.scrollWidth > label.clientWidth + 0.5,
          detailEllipsized: detail ? detail.scrollWidth > detail.clientWidth + 0.5 : null,
        };
      });
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, triggerTop: t.top, innerWidth: window.innerWidth, rows };
    },
    { names: labels, trigger },
  );
}

test('1440: label stays in the panel, detail ellipsizes first, panel inside the viewport', async () => {
  const page = await open(1440);
  // The short caption fits: no ellipsis anywhere.
  const short = await openAndMeasure(page, 'button[aria-label="Revenue: Excluding revenue"]', ['Excluding revenue', 'Including revenue']);
  expect(short.left).toBeGreaterThanOrEqual(VIEWPORT_PAD - 0.5);
  expect(short.right).toBeLessThanOrEqual(short.innerWidth - VIEWPORT_PAD + 0.5);
  for (const row of short.rows) expect(row.labelInPanel).toBe(true);
  for (const row of short.rows) expect(row.labelEllipsized).toBe(false);
  for (const row of short.rows) expect(row.detailEllipsized).toBe(false);
  await page.keyboard.press('Escape');
  // A caption too long for the 22rem panel ellipsizes; the label keeps its full text.
  const long = await openAndMeasure(page, 'button[aria-label="Long: Including revenue"]', ['Including revenue', 'Beta']);
  expect(long.right).toBeLessThanOrEqual(long.innerWidth - VIEWPORT_PAD + 0.5);
  expect(long.rows[0]!.labelInPanel).toBe(true);
  expect(long.rows[0]!.labelEllipsized).toBe(false);
  expect(long.rows[0]!.detailEllipsized).toBe(true);
  await page.keyboard.press('Escape');
  // A label too long for the panel ellipsizes inside it: its right edge never passes the panel edge.
  const wide = await openAndMeasure(page, 'button[aria-label="Wide: Short"]', ['A label far wider than the twenty two rem panel can hold at all', 'Short']);
  expect(wide.right).toBeLessThanOrEqual(wide.innerWidth - VIEWPORT_PAD + 0.5);
  expect(wide.rows[0]!.labelInPanel).toBe(true);
  expect(wide.rows[0]!.labelEllipsized).toBe(true);
  expect(wide.rows[1]!.labelInPanel).toBe(true);
  await page.close();
});

test('1440: bottom-pinned trigger opens upward, rows inside the panel', async () => {
  const page = await open(1440);
  const up = await openAndMeasure(page, 'button[aria-label="Drop: Including revenue"]', ['Including revenue', 'Beta']);
  expect(up.bottom).toBeLessThanOrEqual(up.triggerTop + 0.5);
  expect(up.top).toBeGreaterThanOrEqual(VIEWPORT_PAD - 0.5);
  expect(up.left).toBeGreaterThanOrEqual(VIEWPORT_PAD - 0.5);
  expect(up.right).toBeLessThanOrEqual(up.innerWidth - VIEWPORT_PAD + 0.5);
  for (const row of up.rows) expect(row.labelInPanel).toBe(true);
  expect(up.rows[0]!.labelEllipsized).toBe(false);
  expect(up.rows[0]!.detailEllipsized).toBe(false);
  await page.close();
});

test('390: sheet rows keep the label whole, detail ellipsizes', async () => {
  const page = await open(390);
  const sheet = await openAndMeasure(page, 'button[aria-label="Long: Including revenue"]', ['Including revenue', 'Beta']);
  for (const row of sheet.rows) expect(row.labelInPanel).toBe(true);
  expect(sheet.rows[0]!.labelEllipsized).toBe(false);
  expect(sheet.rows[0]!.detailEllipsized).toBe(true);
  expect(sheet.right).toBeLessThanOrEqual(sheet.innerWidth + 0.5);
  await page.close();
});
