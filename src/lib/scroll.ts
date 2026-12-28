/** The pane that actually scrolls: the innermost <main> that overflows (docs/blog nest their own scroller
 *  inside the shell's <main>), never the window. */
export function scrollPane(top = 0, behavior: ScrollBehavior = 'smooth'): void {
  [...document.querySelectorAll('main')]
    .reverse()
    .find((m) => m.scrollHeight > m.clientHeight)
    ?.scrollTo({ top, behavior });
}

/** Two panes that pan together (a pinned header over its rows): `mirror(from, to)` copies `from.scrollLeft` to `to`,
 *  only when they differ (so the echo scroll event it causes ends the loop). `now` copies at once (the rows drive
 *  the header, no lag); otherwise once per frame (the header drives the rows: focus scrolled it). */
export function mirrorX(): (from: HTMLElement | null, to: HTMLElement | null, now?: boolean) => void {
  let id = 0;
  return (from, to, now) => {
    cancelAnimationFrame(id);
    const copy = () => {
      if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
    };
    if (now) copy();
    else id = requestAnimationFrame(copy);
  };
}
