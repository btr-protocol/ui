/** Series paths and fills of the kit: bars, step lines, the TVLC top-to-bottom area fade and stacked bands. */
import uPlot from 'uplot';
import { withAlpha } from '../marks';

/** Bars: `size` is [width fraction of the slot, max px] (uPlot's bars builder). The default leaves a 10% gap per side. */
export const barsPath = (size: [number, number] = [0.8, 100]): uPlot.Series.PathBuilder => uPlot.paths.bars!({ size, align: 0 });

/** Step line: each value holds until the next sample. */
export const stepPath = (): uPlot.Series.PathBuilder => uPlot.paths.stepped!({ align: 1 });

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

/**
 * Bands for stacked areas: the caller stacks the data (running totals) and passes, per series, the
 * index of the series it sits on (`base`) and its fill.
 */
export const stackBands = (levels: { top: number; base: number; fill: uPlot.Band.Fill }[]): uPlot.Band[] =>
  levels.map(({ top, base, fill }) => ({ series: [top, base] as [number, number], fill }));
