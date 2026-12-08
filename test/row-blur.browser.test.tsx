// A linked row's highlight in real Chromium (playwright-core): a mouse click focuses the tab stop, and that focus must end
// with the pointer's leave; keyboard focus (`:focus-visible`) must survive it. Focus-visible is a browser heuristic, so a
// DOM shim can't stand in for it. Needs Chromium (`bunx playwright install chromium`, or CHROMIUM_PATH).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';

const root = join(import.meta.dir, '..');
const cache = join(root, 'node_modules/.cache/row-blur-browser');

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
  const built = await Bun.build({ entrypoints: [join(root, 'test/fixtures/row-blur-page.tsx')], outdir: cache, naming: 'page.js', format: 'iife', target: 'browser' });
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

/** Runs `steps` on a fresh page; the row `a` (tab stop, holds a button), row `b` below it. */
async function run(steps: (page: Page) => Promise<void>): Promise<void> {
  const ctx = await (await launching!).newContext({ serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    await page.goto(`file://${join(cache, 'index.html')}`);
    await steps(page);
  } finally {
    await ctx.close();
  }
}

/** The hover key, whether the row is focused, and whether its emphasis mark is on. */
const state = (page: Page) =>
  page.evaluate(() => ({
    hover: (window as unknown as { hover: () => string | null }).hover(),
    focus: document.activeElement?.id || null,
    emph: document.getElementById('row')!.hasAttribute('data-emph'),
  }));

const IN_ROW = { x: 300, y: 12 }; // the row's body, right of its button
const OUT = { x: 300, y: 300 }; // below the table

test('a mouse click on the row: highlight and focus end when the pointer leaves', () =>
  run(async (page) => {
    await page.mouse.click(IN_ROW.x, IN_ROW.y);
    expect(await state(page)).toEqual({ hover: 'a', focus: 'row', emph: true });
    await page.mouse.move(OUT.x, OUT.y);
    expect(await state(page)).toEqual({ hover: null, focus: null, emph: false });
  }));

test('a mouse click on the button in the row: a move within the row keeps it, leaving the row clears it', () =>
  run(async (page) => {
    await page.click('#cell');
    expect(await state(page)).toEqual({ hover: 'a', focus: 'cell', emph: true });
    await page.mouse.move(IN_ROW.x, IN_ROW.y);
    expect(await state(page)).toEqual({ hover: 'a', focus: 'cell', emph: true });
    await page.mouse.move(OUT.x, OUT.y);
    expect(await state(page)).toEqual({ hover: null, focus: null, emph: false });
  }));

test('keyboard focus on the row survives the pointer entering and leaving it', () =>
  run(async (page) => {
    await page.keyboard.press('Tab');
    expect(await state(page)).toEqual({ hover: 'a', focus: 'row', emph: true });
    await page.mouse.move(IN_ROW.x, IN_ROW.y);
    await page.mouse.move(OUT.x, OUT.y);
    expect(await state(page)).toEqual({ hover: 'a', focus: 'row', emph: true });
  }));

test('a pointer hover without focus still clears on leave', () =>
  run(async (page) => {
    await page.mouse.move(IN_ROW.x, IN_ROW.y);
    expect(await state(page)).toEqual({ hover: 'a', focus: null, emph: true });
    await page.mouse.move(OUT.x, OUT.y);
    expect(await state(page)).toEqual({ hover: null, focus: null, emph: false });
  }));

test('a popover trigger in the row keeps its focus while the pointer moves into its open panel', () =>
  run(async (page) => {
    await page.click('#pop');
    expect(await page.getAttribute('#pop', 'aria-expanded')).toBe('true');
    const box = (await page.locator('#panel').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    expect(await state(page)).toEqual({ hover: 'a', focus: 'pop', emph: true });
  }));
