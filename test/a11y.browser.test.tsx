// Real-Chromium AAA checks: touch table-row pitch, linked-row dimming keeps text 7:1, forced-colours controls stay visible.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { launch } from './browser';

let kit: Awaited<ReturnType<typeof launch>>;
beforeAll(async () => void (kit = await launch('a11y-page')), 120000);
afterAll(async () => void (await kit?.browser.close().catch(() => {})), 40000);

const lum = (rgb: number[]) => rgb.reduce((s, c, i) => { c /= 255; return s + (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!; }, 0);
const ratio = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };

describe('touch table rows (pointer: coarse)', () => {
  for (const id of ['plain', 'virt'])
    test(`${id}: rows holding a control keep a >= 44px pitch and each centre hits its own button`, async () => {
      const ctx = await kit.browser.newContext({ viewport: { width: 800, height: 900 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      await page.goto(kit.url.light!);
      await page.waitForSelector(`#${id} button[aria-label="addr b"]`);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      const m = await page.evaluate((scope) => {
        const bs = ['a', 'b', 'c'].map((x) => document.querySelector<HTMLElement>(`#${scope} button[aria-label="addr ${x}"]`)!);
        const own = bs.map((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; });
        const pad = bs.map((b) => { const r = b.getBoundingClientRect(); const a = getComputedStyle(b, '::after'); return { h: parseFloat(a.height), cy: r.y + r.height / 2 }; });
        return { own, pitch: [pad[1]!.cy - pad[0]!.cy, pad[2]!.cy - pad[1]!.cy], pad: pad.map((p) => p.h) };
      }, id);
      expect(m.own).toEqual([true, true, true]);
      for (const p of m.pitch) expect(p).toBeGreaterThanOrEqual(44);
      for (const h of m.pad) expect(h).toBeGreaterThanOrEqual(44);
      await ctx.close();
    });
});

describe('copy / explorer glyphs in a touch table row', () => {
  test('each is a >= 44x44 box; centre and 20px left/right probes hit the own button, never the neighbour', async () => {
    const ctx = await kit.browser.newContext({ viewport: { width: 800, height: 900 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(kit.url.light!);
    await page.waitForSelector('#addr button[aria-label="Copy address"]');
    const m = await page.evaluate(() => {
      const row = document.querySelector('#addr tbody tr')!;
      const pair = [row.querySelector<HTMLElement>('button[aria-label="Copy address"]')!, row.querySelector<HTMLElement>('button[aria-label^="View address"]')!];
      const r = pair.map((b) => b.getBoundingClientRect());
      const probes = pair.map((b, i) => [-20, 0, 20].map((dx) => document.elementFromPoint(r[i]!.x + r[i]!.width / 2 + dx, r[i]!.y + r[i]!.height / 2) === b));
      return { w: r.map((x) => x.width), h: r.map((x) => x.height), gap: r[1]!.left - r[0]!.right, probes };
    });
    for (const v of [...m.w, ...m.h]) expect(v).toBeGreaterThanOrEqual(44);
    expect(m.gap).toBeGreaterThanOrEqual(0);
    expect(m.probes).toEqual([[true, true, true], [true, true, true]]);
    await ctx.close();
  });
});

describe('linked-row dimming (light + dark)', () => {
  for (const theme of ['light', 'dark'])
    test(`${theme}: dim / hidden fade only the colour key; text keeps its colour, opacity 1, 7:1`, async () => {
      const page = await kit.browser.newPage({ viewport: { width: 800, height: 600 } });
      await page.goto(kit.url[theme]!);
      await page.waitForSelector('#linked p');
      const m = await page.evaluate(() => {
        const rgb = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const ps = [...document.querySelectorAll<HTMLElement>('#linked p')];
        const bg = rgb(getComputedStyle(document.body).backgroundColor);
        return {
          bg,
          rows: ps.map((p) => ({ op: getComputedStyle(p).opacity, color: rgb(getComputedStyle(p).color), sw: getComputedStyle(p.querySelector('[data-sw]')!).opacity, deco: getComputedStyle(p).textDecorationLine })),
        };
      });
      const [dim, hid, plain] = m.rows;
      expect([dim!.op, hid!.op, plain!.op]).toEqual(['1', '1', '1']);
      expect([dim!.sw, hid!.sw, plain!.sw]).toEqual(['0.35', '0.35', '1']);
      expect(hid!.deco).toBe('line-through');
      expect(dim!.color).toEqual(plain!.color);
      expect(ratio(dim!.color, m.bg)).toBeGreaterThanOrEqual(7);
      await page.close();
    });
});

describe('forced colours', () => {
  test('switch thumb, slider thumb and slider fill stay visible; the on-switch and the track are drawn', async () => {
    const page = await kit.browser.newPage({ viewport: { width: 800, height: 600 }, forcedColors: 'active' });
    await page.goto(kit.url.light!);
    await page.waitForSelector('#fc input');
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    const m = await page.evaluate(() => {
      const css = (el: Element) => { const s = getComputedStyle(el); return { bg: s.backgroundColor, border: s.borderTopColor, bw: s.borderTopWidth, outline: s.outlineStyle }; };
      const canvas = getComputedStyle(document.body).backgroundColor;
      const thumbs = ['#sw-off', '#sw-on'].map((s) => css(document.querySelector(s)!.nextElementSibling!));
      const slider = document.querySelector('.slider-hit')!;
      return { canvas, thumbs, track: css(slider), fill: css(slider.firstElementChild!), sThumb: css(slider.lastElementChild!), on: css(document.querySelector('#sw-on')!), off: css(document.querySelector('#sw-off')!) };
    });
    const seen = (c: { bg: string }) => c.bg !== m.canvas && c.bg !== 'rgba(0, 0, 0, 0)';
    for (const t of m.thumbs) expect(seen(t), `switch thumb ${JSON.stringify(t)} vs ${m.canvas}`).toBe(true);
    expect(seen(m.fill)).toBe(true);
    expect(seen(m.sThumb)).toBe(true);
    expect(m.sThumb.bw).not.toBe('0px');
    expect(m.track.outline).toBe('solid');
    expect(m.on.bg).not.toBe(m.off.bg); // on-state is distinguishable
    await page.close();
  });
});
