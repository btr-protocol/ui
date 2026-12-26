// Shared Chromium page builder for the a11y browser tests: bundle a fixture + Tailwind-compile the kit CSS, launch headless Chromium.
// Needs Chromium (`bunx playwright install chromium`, or CHROMIUM_PATH).
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const root = join(import.meta.dir, '..');

function chromium(): string | undefined {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  for (const base of [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright')]) {
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse())
      for (const sub of readdirSync(join(base, d))) {
        const bin = join(base, d, sub, 'chrome-headless-shell');
        if (existsSync(bin)) return bin;
      }
  }
}

/** Builds `test/fixtures/<fixture>.tsx` into node_modules/.cache/<fixture>; returns the page URL per `<html class>` and the launched browser. */
export async function launch(fixture: string, themes = ['dark', 'light']) {
  const exe = chromium();
  if (!exe) throw new Error('no Chromium: bunx playwright install chromium (or set CHROMIUM_PATH)');
  const cache = join(root, 'node_modules/.cache', fixture);
  mkdirSync(cache, { recursive: true });
  const built = await Bun.build({ entrypoints: [join(root, `test/fixtures/${fixture}.tsx`)], outdir: cache, naming: 'page.js', format: 'iife', target: 'browser', define: { 'import.meta.url': JSON.stringify(`file://${root}/src/lib/assets.ts`) } });
  if (!built.success) throw new Error(built.logs.join('\n'));
  writeFileSync(join(cache, 'in.css'), `@import "${join(root, 'src/styles/index.css')}";`);
  writeFileSync(join(cache, 'tw.config.js'), `import preset from '${join(root, 'src/styles/tailwind.preset.js')}'; export default { presets: [preset], content: ['${root}/src/**/*.{ts,tsx}', '${root}/test/fixtures/${fixture}.tsx'] };`);
  const tw = Bun.spawnSync([join(root, 'node_modules/.bin/tailwindcss'), '-c', join(cache, 'tw.config.js'), '-i', join(cache, 'in.css'), '-o', join(cache, 'page.css')], { stderr: 'pipe' });
  if (tw.exitCode) throw new Error(tw.stderr.toString());
  const url: Record<string, string> = {};
  for (const t of themes) {
    writeFileSync(join(cache, `${t}.html`), `<!doctype html><html class="${t}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="page.css"></head><body><script src="page.js"></script></body></html>`);
    url[t] = `file://${join(cache, `${t}.html`)}`;
  }
  const { chromium: pw } = await import('playwright-core');
  return { url, browser: await pw.launch({ executablePath: exe }) };
}
