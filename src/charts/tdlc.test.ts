import { describe, expect, test } from 'bun:test';
import type { IChartApi } from 'lightweight-charts';
import { adoptChart, ifChartAlive, rearmAutoScale, removeChart, whenHostReady } from './tdlc';

// bun test has no `document`, so createChart cannot mount a real instance here.
function stubChart(onRemove: () => void): IChartApi {
  return { remove: onRemove } as unknown as IChartApi;
}

describe('TDLC lifecycle', () => {
  test('ifChartAlive skips when disposed', () => {
    let n = 0;
    ifChartAlive({ current: true }, () => {
      n++;
    });
    expect(n).toBe(0);
  });

  test('ifChartAlive runs when alive and swallows throws', () => {
    let n = 0;
    ifChartAlive({ current: false }, () => {
      n++;
    });
    expect(n).toBe(1);
    ifChartAlive({ current: false }, () => {
      throw new Error('Object is disposed');
    });
  });

  test('removeChart no-ops null and swallows throw', () => {
    removeChart(null);
    removeChart(undefined);
    removeChart(
      stubChart(() => {
        throw new Error('Object is disposed');
      }),
    );
  });

  test('whenHostReady resolves null if cancelled before a host exists', async () => {
    const el = await whenHostReady(
      () => null,
      () => true,
    );
    expect(el).toBeNull();
  });

  test('adoptChart keeps a live instance and removes a cancelled one', () => {
    const live = { n: 0 };
    const dead = { n: 0 };
    const keep = stubChart(() => {
      live.n++;
    });
    const drop = stubChart(() => {
      dead.n++;
    });
    expect(adoptChart(false, keep)).toBe(keep);
    expect(live.n).toBe(0);
    expect(adoptChart(true, drop)).toBeNull();
    expect(dead.n).toBe(1);
  });
});

describe('rearmAutoScale', () => {
  test('re-enables autoscale on every pane scale and survives a missing one', () => {
    const hits: string[] = [];
    const chart = {
      panes: () => [{}, {}],
      priceScale: (id: string, pane: number) => {
        if (id === 'left' && pane === 1) throw new Error('no scale');
        return {
          applyOptions: (o: { autoScale?: boolean }) => {
            if (o.autoScale) hits.push(`${id}:${pane}`);
          },
        };
      },
    } as unknown as IChartApi;
    rearmAutoScale(chart);
    expect(hits).toEqual(['right:0', 'left:0', 'right:1']);
  });
});
