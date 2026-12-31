import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { chartColors } from '../src/charts/colors';
import { useDom } from './dom';

useDom();

test('chartBorder resolves the opaque --border-color token for canvas in both themes', () => {
  const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const darkOverlay = css.match(/--border-overlay:\s*(#[0-9a-fA-F]{6})\s*;/)?.[1];
  const lightBorder = css.match(/\.light\s*\{[\s\S]*?--border-color:\s*(#[0-9a-fA-F]{6})\s*;/)?.[1];
  expect(darkOverlay).toMatch(/^#[0-9a-f]{6}$/i);
  expect(lightBorder).toMatch(/^#[0-9a-f]{6}$/i);
  for (const hex of [darkOverlay!, lightBorder!]) {
    document.documentElement.style.setProperty('--border-color', hex);
    const parsed = chartColors().chartBorder;
    expect(parsed).toMatch(/^#[0-9a-f]{6}$/);
    expect(parsed).toBe(hex.toLowerCase());
  }
});
