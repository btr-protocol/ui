/**
 * The "+" cross grid of a pane: calendar-nice x crosses against nice y crosses, painted under the series
 * (`drawClear` runs before uPlot draws any series). The step choice is `crossSteps.ts`.
 */
import type uPlot from 'uplot';
import { colors } from './uplot';
import { crossTimes, yTicks } from './crossSteps';

/** Half the arm of one cross, CSS px. */
const ARM = 3;

export function crossGrid(): uPlot.Plugin {
  return {
    hooks: {
      drawClear(u) {
        const xMin = u.scales.x.min;
        const xMax = u.scales.x.max;
        const yMin = u.scales.y?.min;
        const yMax = u.scales.y?.max;
        if (xMin == null || xMax == null || yMin == null || yMax == null) return;
        const pr = u.ctx.canvas.width / u.width;
        const { left, top, width, height } = u.bbox;
        const right = left + width;
        const bottom = top + height;
        const arm = ARM * pr;
        const ys = yTicks(yMin, yMax).map((p) => u.valToPos(p, 'y', true));
        u.ctx.save();
        u.ctx.strokeStyle = colors().chartBorder;
        u.ctx.lineWidth = pr;
        u.ctx.beginPath();
        for (const t of crossTimes(xMin * 1000, xMax * 1000).times) {
          const x = u.valToPos(t, 'x', true);
          if (x < left || x > right) continue;
          for (const y of ys) {
            if (y < top || y > bottom) continue;
            u.ctx.moveTo(x - arm, y);
            u.ctx.lineTo(x + arm, y);
            u.ctx.moveTo(x, y - arm);
            u.ctx.lineTo(x, y + arm);
          }
        }
        u.ctx.stroke();
        u.ctx.restore();
      },
    },
  };
}
