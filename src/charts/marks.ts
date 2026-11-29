/** THE look of a selectable area mark (a Sankey ribbon/node, a treemap tile), so charts that cross-filter
 *  one another read as one system: same fills, same selected stroke, same dimming, same type. */

/** Fill opacity of an area mark at rest, under the pointer, and outside a non-empty selection. */
export const MARK_FILL = { idle: 0.32, hover: 0.5, dim: 0.08 } as const;
/** Opacity of a whole solid mark (node bar, tile with its text) outside a non-empty selection. */
export const MARK_DIM = 0.4;
/** Selected mark: a `currentColor` stroke of this width on a `text-fg-0` element (a tile: `ring-2 ring-fg-0`). */
export const MARK_STROKE = 2;
export const MARK_SELECTED_RING = 'ring-2 ring-inset ring-fg-0';
/** Mark title (tile name) and mark label (node name, tile figures). */
export const MARK_TITLE = 'text-xs font-semibold text-fg-0';
export const MARK_LABEL = 'text-2xs font-medium text-fg-1';

/** `#rrggbb` plus an alpha byte for `opacity` (0..1): a CSS fill without an opacity property. */
export const withAlpha = (hex: string, opacity: number): string =>
  `${hex.slice(0, 7)}${Math.round(Math.max(0, Math.min(1, opacity)) * 255)
    .toString(16)
    .padStart(2, '0')}`;
