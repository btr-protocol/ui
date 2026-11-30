/** The ONE base option set for every lightweight-charts canvas: layout, axes, crosshair. Callers
 *  spread their own extras on top; the shared values (rightOffset, axis floor, font) never drift. */
import type { ColorType } from 'lightweight-charts';
import type { ThemeColors } from './colors';

/** Price-scale width floor: fits "$450.00K" at 10px. */
export const AXIS_MIN_WIDTH = 44;
export const RIGHT_OFFSET = 8;

type Colors = Pick<ThemeColors, 'chartText' | 'chartBorder' | 'bg2' | 'fg2'>;

export function baseChartOptions(
  c: Colors,
  { fontFamily, timeAxis = true }: { fontFamily: string; timeAxis?: boolean },
) {
  const scale = {
    borderColor: c.chartBorder,
    textColor: c.chartText,
    scaleMargins: { top: 0.12, bottom: 0.08 },
    minimumWidth: AXIS_MIN_WIDTH,
  };
  return {
    layout: {
      background: { type: 'solid' as ColorType.Solid, color: 'transparent' },
      textColor: c.chartText,
      fontFamily,
      // Axis type drives the price-scale WIDTH; 10px matches the chart captions.
      fontSize: 10,
      attributionLogo: false,
      panes: { separatorColor: c.chartBorder, separatorHoverColor: c.chartBorder, enableResize: false },
    },
    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
    timeScale: {
      borderColor: c.chartBorder,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: RIGHT_OFFSET,
      visible: timeAxis,
    },
    rightPriceScale: { ...scale, visible: true },
    leftPriceScale: { ...scale, visible: false },
    crosshair: {
      mode: 0 as const,
      vertLine: { labelBackgroundColor: c.bg2, color: c.fg2 },
      horzLine: { labelBackgroundColor: c.bg2, color: c.fg2 },
    },
  };
}
