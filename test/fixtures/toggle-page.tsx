// Page for test/toggle-keys.browser.test.tsx: one `toggleHandlers` button over a real link; every toggle call and
// every click the button receives is logged on `window.log`.
import { createSeriesLink, toggleHandlers } from '../../src/charts/SeriesHover';
import { render } from 'preact';

const log: string[] = [];
(window as unknown as { log: string[] }).log = log;
const link = createSeriesLink();
const toggle = link.toggle;
link.toggle = (key, solo, drawn) => {
  log.push(`toggle:${key}:${!!solo}`);
  toggle(key, solo, drawn);
};
document.addEventListener('click', (e) => log.push(`click:${e.altKey}`), true);

render(
  <button type="button" id="t" {...toggleHandlers(link, 'a', ['a', 'b'])}>
    a
  </button>,
  document.body,
);
