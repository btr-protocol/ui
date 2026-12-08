// Shared happy-dom harness: register per test file (not globally in bunfig) so the string-render tests keep running without a DOM.
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { afterAll, beforeAll } from 'bun:test';
import { act } from 'preact/test-utils';
import { render } from 'preact';
import { loadUPlot } from '../src/charts/uplot/lib';

export function useDom() {
  beforeAll(() => GlobalRegistrator.register({ url: 'http://localhost/' }));
  afterAll(() => GlobalRegistrator.unregister());
}
/** A real uPlot under happy-dom: a 400x200 box for every element and an inert 2D context, restored after the suite. */
export function useUPlotDom() {
  useDom();
  const restore: (() => void)[] = [];
  beforeAll(async () => {
    await loadUPlot();
    const el = HTMLElement.prototype;
    for (const k of ['clientWidth', 'clientHeight'] as const) {
      const d = Object.getOwnPropertyDescriptor(el, k);
      Object.defineProperty(el, k, { configurable: true, get: () => (k === 'clientWidth' ? 400 : 200) });
      restore.push(() => (d ? Object.defineProperty(el, k, d) : delete (el as Partial<HTMLElement>)[k]));
    }
    const ctx: object = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : k === 'measureText' ? () => ({ width: 0 }) : () => ctx),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
    const g = globalThis as { Path2D?: unknown };
    const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown };
    const [path2d, getContext] = [g.Path2D, proto.getContext];
    g.Path2D = class {
      moveTo() {}
      lineTo() {}
      rect() {}
      arc() {}
      closePath() {}
      bezierCurveTo() {}
      quadraticCurveTo() {}
      addPath() {}
    };
    proto.getContext = function (this: HTMLCanvasElement) {
      (ctx as { canvas?: unknown }).canvas = this;
      return ctx;
    };
    restore.push(() => {
      g.Path2D = path2d;
      proto.getContext = getContext;
    });
  });
  afterAll(() => {
    for (const r of restore.reverse()) r();
  });
}
export function mount(vnode: preact.ComponentChild) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  act(() => render(vnode, host));
  return { host, unmount: () => act(() => render(null, host)) };
}
export { act };
export const key = (el: Element | Document, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
export const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
/** Poll until `cond` holds (history/popstate and debounced renders settle asynchronously); throws when it never does. */
export async function until(cond: () => boolean, ms = 1000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  if (!cond()) throw new Error(`until: condition not met within ${ms} ms`);
}
