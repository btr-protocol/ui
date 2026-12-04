/**
 * uPlot itself, loaded on the first mount: a route pays for the library only once it draws a chart
 * (the static closure carries this layer, not the 50 kB library). Every caller below a mount (draw
 * hooks, path builders, sync) runs after the load, so `uplotLib()` is set there.
 */
import type uPlot from 'uplot';
import { guardedImport } from '../../lib/importGuard';

let lib: typeof uPlot | null = null;
let pending: Promise<typeof uPlot> | null = null;

/** The library once loaded, else null. */
export const uplotLib = (): typeof uPlot | null => lib;

/** Loads the library once, through the app's import guard (a chunk a deploy deleted is classified
 *  there). A browser memoises a failed module fetch for the page's life, so the reload is the retry;
 *  `pending` is still cleared so a later mount asks again. */
export const loadUPlot = (): Promise<typeof uPlot> =>
  (pending ??= guardedImport(() => import('uplot')).then(
    (m) => (lib = m.default),
    (e: unknown) => {
      pending = null;
      throw e;
    },
  ));
