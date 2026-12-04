/**
 * uPlot itself, loaded on the first mount: a route pays for the library only once it draws a chart
 * (the static closure carries this layer, not the 50 kB library). Every caller below a mount (draw
 * hooks, path builders, sync) runs after the load, so `uplotLib()` is set there.
 */
import type uPlot from 'uplot';

let lib: typeof uPlot | null = null;
let pending: Promise<typeof uPlot> | null = null;

/** The library once loaded, else null. */
export const uplotLib = (): typeof uPlot | null => lib;

/** Loads the library once; a failed load is retried by the next caller. */
export const loadUPlot = (): Promise<typeof uPlot> =>
  (pending ??= import('uplot').then(
    (m) => (lib = m.default),
    (e: unknown) => {
      pending = null;
      throw e;
    },
  ));
