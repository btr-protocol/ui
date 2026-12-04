/** Series paths and fills of the kit: bars and the TVLC top-to-bottom area fade. */
import type uPlot from 'uplot';
import { uplotLib } from './lib';
import { withAlpha } from '../marks';

/** Bars: `size` is [width fraction of the slot, max px] (uPlot's bars builder). The default leaves a 13% gap per slot. */
export const barsPath = (size: [number, number] = [0.87, 100]): uPlot.Series.PathBuilder => {
  // Built at first draw: options are built before the library loads.
  let bars: uPlot.Series.PathBuilder | undefined;
  return (u, sidx, i0, i1) => (bars ??= uplotLib()!.paths.bars!({ size, align: 0 }))(u, sidx, i0, i1);
};

/**
 * Area fill that fades from `top` alpha at the plot top to `bottom` alpha at the bottom (TVLC area
 * look: 0.28 to 0.02). `hex` is #rrggbb. Re-create after a theme switch: the colour is baked in.
 */
export const fadeFill =
  (hex: string, top = 0.28, bottom = 0.02) =>
  (u: uPlot): CanvasGradient => {
    const g = u.ctx.createLinearGradient(0, u.bbox.top, 0, u.bbox.top + u.bbox.height);
    g.addColorStop(0, withAlpha(hex, top));
    g.addColorStop(1, withAlpha(hex, bottom));
    return g;
  };
