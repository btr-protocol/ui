import { afterEach, describe, expect, test } from 'bun:test';
import { render } from 'preact';
import { SettingRow, Slider } from '../src';
import { useDom } from './dom';

useDom();

describe('Slider keyboard accessibility', () => {
  const hosts: HTMLDivElement[] = [];
  afterEach(() => {
    for (const h of hosts.splice(0)) h.remove();
  });

  const mount = (props: Partial<Parameters<typeof Slider>[0]>) => {
    const host = document.createElement('div');
    hosts.push(host);
    document.body.appendChild(host);
    const seen: number[][] = [];
    render(<Slider value={[50]} min={0} max={100} step={5} onValueChange={(v) => seen.push(v)} {...props} />, host);
    const el = host.querySelector('[role="slider"]') as HTMLElement;
    const key = (k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    return { el, seen, key };
  };

  test('exposes role, aria range/value and focusable tabIndex', () => {
    const { el } = mount({});
    expect(el.getAttribute('aria-valuemin')).toBe('0');
    expect(el.getAttribute('aria-valuemax')).toBe('100');
    expect(el.getAttribute('aria-valuenow')).toBe('50');
    expect(el.getAttribute('aria-valuetext')).toBe('50');
    expect(el.getAttribute('aria-orientation')).toBe('horizontal');
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.className).toContain('focus-visible:ring-2');
  });

  test('arrows move by step, Page keys by ten steps, Home/End reach the bounds', () => {
    const { seen, key } = mount({});
    key('ArrowRight');
    key('ArrowUp');
    key('ArrowLeft');
    key('ArrowDown');
    key('PageUp');
    key('PageDown');
    key('Home');
    key('End');
    expect(seen).toEqual([[55], [55], [45], [45], [100], [0], [0], [100]]);
  });

  test('a step past the end clamps to the bound; an unhandled key emits nothing', () => {
    const { seen, key } = mount({ value: [98] });
    key('ArrowRight');
    key('Enter');
    expect(seen).toEqual([[100]]);
  });

  test('disabled removes it from the tab order and ignores keys; readOnly ignores keys', () => {
    const disabled = mount({ disabled: true });
    expect(disabled.el.getAttribute('tabindex')).toBe('-1');
    disabled.key('ArrowRight');
    expect(disabled.seen).toEqual([]);
    const readOnly = mount({ readOnly: true });
    expect(readOnly.el.getAttribute('aria-readonly')).toBe('true');
    readOnly.key('ArrowRight');
    expect(readOnly.seen).toEqual([]);
  });
});

describe('Slider accessible name and min-relative keyboard snap', () => {
  const mount = (vnode: preact.ComponentChild) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    render(vnode, host);
    return host;
  };

  test('SettingRow htmlFor names the slider through label for and aria-label', () => {
    const host = mount(
      <SettingRow label="Ring count" htmlFor="ring-slider">
        <Slider id="ring-slider" aria-label="Ring count" value={[8]} min={4} max={32} step={1} />
      </SettingRow>,
    );
    const slider = host.querySelector('[role="slider"]')!;
    const label = host.querySelector('label')!;
    expect(label.getAttribute('for')).toBe('ring-slider');
    expect(slider.id).toBe('ring-slider');
    expect(slider.getAttribute('aria-label')).toBe('Ring count');
    expect(label.textContent).toContain('Ring count');
    host.remove();
  });

  test('arrow keys snap on the same min-relative grid as pointer dragging (off-grid value)', () => {
    const host = mount(
      <Slider value={[14]} min={2} max={100} step={5} onValueChange={(v) => (seen = v)} />,
    );
    const el = host.querySelector('[role="slider"]') as HTMLElement;
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    // min=2, step=5 grid: 2, 7, 12, 17 ...; 14 + 5 = 19 snaps to 17 (not 19, not 20).
    expect(seen).toEqual([17]);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(seen).toEqual([7]);
    host.remove();
  });
});
let seen: number[] = [];
