// BTR Tailwind preset (the btr.markets theme). No content globs: consumers add the kit sources to their own
// `content`, e.g. './node_modules/@btr-protocol/ui/src/**/*.{ts,tsx}'.
/** The z-index scale (numbers). Same values as `--z-index-*` in tokens.css and `Z` in lib/zIndex.ts (test/zIndex.test.ts keeps them equal). */
export const zIndexScale = {
  base: '0',
  raised: '1',
  overlay: '5',
  label: '8',
  sticky: '10',
  rail: '30',
  header: '40',
  footer: '41',
  fullscreen: '90',
  modal: '100',
  dropdown: '110',
  tooltip: '120',
  toast: '130',
};

/** Tailwind `theme.extend.zIndex`: each layer reads its `--z-index-*` token. A consumer whose config does not use this preset spreads it (and imports tokens.css), or spreads `zIndexScale` for the raw numbers. */
export const zIndexTheme = Object.fromEntries(Object.keys(zIndexScale).map((k) => [k, `var(--z-index-${k})`]));

/** @type {import('tailwindcss').Config} */
export default {
  // `hover:` compiles under (hover: hover): a tap never leaves a sticky hover state.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      borderRadius: {
        xs: 'var(--radius-xs)' /* 5px - checkboxes, panel items */,
        sm: 'var(--radius-sm)' /* 8px - buttons, inputs, badges */,
        md: 'var(--radius-md)' /* 12px - cards, forms */,
        lg: 'var(--radius-lg)' /* 16px - modals, containers */,
        DEFAULT: 'var(--radius-md)',
      },
      fontSize: {
        // Micro labels: 11px on desktop, 12px floor on touch (--fs-2xs in tokens.css). Scale: lib/design.ts TYPE_SIZES.
        '2xs': 'var(--fs-2xs)',
      },
      zIndex: zIndexTheme,
      transitionDuration: { DEFAULT: 'var(--dur-2)' },
      transitionTimingFunction: { DEFAULT: 'var(--ease)' },
      borderWidth: {
        DEFAULT: 'var(--border-width)',
      },
      fontFamily: {
        title: 'var(--font-title)',
        mono: 'var(--font-mono)',
      },
      borderColor: {
        DEFAULT: 'var(--border-color)',
        primary: 'var(--border-color-primary)',
      },
      // Focus/selection ring: --focus (>= 3:1 on every surface), never the raw --primary swatch (2.18:1 on the light page).
      ringColor: {
        DEFAULT: 'var(--focus)',
        primary: 'var(--focus)',
      },
      boxShadow: { sm: 'var(--shadow-sm)', lg: 'var(--shadow-float)' }, // resting panel / floating overlay
      // Coloured TEXT resolves to the --fg-* sentiment tokens, coloured FILL keeps the raw swatch.
      // Both themes define --fg-* as AAA (>= 7:1) tones apart from the swatches. Mapping it here rather than renaming ~110 `text-primary`/`text-green`
      // call sites keeps one behaviour change in one place.
      textColor: {
        primary: 'var(--fg-primary)',
        secondary: 'var(--fg-secondary)',
        oev: 'var(--fg-secondary)', // the OEV band blue is a fill; as text it is the AAA blue (raw --blue is 3.5:1 on light)
        green: 'var(--fg-success)',
        red: 'var(--fg-error)',
        success: 'var(--fg-success)',
        error: 'var(--fg-error)',
        warning: 'var(--fg-warning)',
        // `fg-3` is the BORDER rung of the ramp (>= 3:1, under the 7:1 text floor), not a text rung. The
        // ~124 `text-fg-3` call sites resolve to the muted TEXT rung instead; `bg-fg-3`,
        // `border-fg-3` and the scrollbar thumb still read the real --fg-3 from `colors` below.
        'fg-3': 'var(--fg-3-text)',
        // Fell through to the raw --red swatch: 3.83:1 on the light page, 3.24:1 on dark bg-2.
        destructive: 'var(--fg-error)',
      },
      colors: {
        primary: 'var(--primary)',
        secondary: 'var(--secondary)',
        // OEV arbitrage band blue - the ONE blue shared by the chart drawables and book rows.
        oev: 'var(--oev)',
        black: 'var(--black)',
        white: 'var(--white)',
        green: 'var(--green)',
        red: 'var(--red)',
        destructive: 'var(--red)',
        'red-solid': 'var(--red-solid)',
        line: 'var(--line-ui)', // strong edge (focus / hover / active), >= 3:1; never a resting border
        border: 'var(--border-color)', // resting borders (controls, segments, cards), >= 1.15:1, avg <= 1.5
        overlay: 'var(--border-overlay)', // quiet overlay hairline, >= 1.15:1, avg <= 1.5
        ring: 'var(--focus)',
        background: 'var(--bg-0)',
        card: 'var(--bg-1)',

        'bg-0': 'var(--bg-0)',
        'bg-1': 'var(--bg-1)',
        'bg-2': 'var(--bg-2)',
        'bg-3': 'var(--bg-3)',
        'bg-4': 'var(--bg-4)',
        'bg-primary': 'var(--bg-primary)',
        'bg-secondary': 'var(--bg-secondary)',
        'bg-negative': 'var(--bg-negative)',
        'bg-green': 'var(--bg-green)',
        'bg-red': 'var(--bg-red)',

        // Translucent surfaces. The bg-* ramp has no alpha channel, so `bg-bg-0/95` compiles to
        // nothing; these are the two cases that genuinely need see-through. See tokens.css.
        glass: 'var(--glass)',
        scrim: 'var(--scrim)',

        'fg-0': 'var(--fg-0)',
        'fg-1': 'var(--fg-1)',
        'fg-2': 'var(--fg-2)',
        'fg-3': 'var(--fg-3)',
      },
    },
  },
  plugins: [
    // `kbd:` = a text field holds focus on a touch device, i.e. the soft keyboard is up and every
    // fixed bar competes with the field for the few rows left (drop the footer, keep the header).
    function ({ addVariant }) {
      addVariant(
        'kbd',
        '@media (pointer: coarse) { :root:has(input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit]):focus, textarea:focus) & }',
      );
    },
    function ({ addUtilities, addVariant }) {
      addVariant('coarse', '@media (pointer: coarse)');
      // Touch scale gate (matches tokens.css): coarse pointer OR a window narrower than lg.
      addVariant('touch', '@media (pointer: coarse), (max-width: 1023.98px)');
      const customUtilities = {
        // Horizontal scroll region (toolbars, wide rows): keeps content reachable
        // on narrow viewports without a scrollbar eating the row's height.
        '.scroll-x': {
          'overflow-x': 'auto',
          'overflow-y': 'hidden',
          'scrollbar-width': 'none',
        },
        '.scroll-x::-webkit-scrollbar': {
          display: 'none',
        },

        // The toolbar cell (TOOLBAR_CELL, ui/toolbar.tsx): ONE height and padding for every toolbar, header and header search.
        '.toolbar-btn': {
          height: 'var(--ctl-m)',
          'padding-left': '0.5rem',
          'padding-right': '0.5rem',
          display: 'flex',
          'align-items': 'center',
          cursor: 'pointer',
          color: 'var(--fg-2)',
          'font-weight': '500',
          'transition-property': 'color, background-color',
          'transition-duration': 'var(--dur-2)',
        },
        '@media (hover: hover)': {
          '.toolbar-btn:hover': { color: 'var(--fg-1)', 'background-color': 'var(--bg-2)' },
        },
        // Touch (a finger, or a window narrower than lg) gets the 44px --ctl-m target: the same rule as the `touch` variant.
        '@media (pointer: coarse), (max-width: 1023.98px)': {
          '.toolbar-btn': { 'min-width': 'var(--ctl-m)', 'justify-content': 'center' },
        },
        // `hit` = a centred ::after that grows the HIT AREA of a small `relative` control, no layout change. Fine pointer:
        // box + 2px per side both ways (never reaches a neighbour >= 4px away). Coarse: >= 44px (AAA 2.5.5), overriding kit.css's generic coarse pad.
        '.hit::after': {
          content: '""',
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: 'calc(100% + 4px)',
          height: 'calc(100% + 4px)',
          transform: 'translate(-50%, -50%)',
        },
        // AFTER the base rule: same specificity, so source order decides.
        '@media (pointer: coarse)': {
          // `.tap-min` is the opt-in floor for any control smaller than --ctl-m on touch (glyphs keep size).
          '.tap-min': { 'min-height': 'var(--ctl-m)', 'min-width': 'var(--ctl-m)', 'justify-content': 'center' },
          '.hit::after': { width: '100%', height: '100%', 'min-width': '44px', 'min-height': '44px' },
        },
        '.toolbar-btn-active': {
          'background-color': 'var(--bg-primary)',
          color: 'var(--fg-primary)',
        },

        // Floating panels (tooltips, popovers, dropdowns)
        '.floating-panel': {
          position: 'fixed',
          'z-index': 'var(--z-index-tooltip)',
          'padding-left': '0.75rem',
          'padding-right': '0.75rem',
          'padding-top': '0.5rem',
          'padding-bottom': '0.5rem',
          'font-size': '0.75rem',
          'font-family': 'var(--font-title)',
          'font-weight': '500',
          color: 'var(--fg-1)',
          'background-color': 'var(--bg-1)',
          border: '1px solid var(--border-overlay)', // quiet overlay boundary, never the 3:1 control line
          'border-radius': 'var(--radius-sm)',
          'box-shadow': 'var(--shadow-float)',
          // Long words wrap instead of widening the panel (its width is clamped in FloatingPanel).
          'overflow-wrap': 'anywhere',
        },
        // Nothing inside a panel is wider than the panel: a fixed-width child (`w-56`) shrinks to the
        // panel. Zero specificity, so a child's own utility (`max-w-72`, `min-w-28`) still wins.
        ':where(.floating-panel) *': {
          'min-width': '0',
          'max-width': '100%',
        },

        // A panel of rows (menu): the rows own their padding so a highlighted row spans edge to edge.
        '.floating-panel.floating-flush': {
          padding: '0',
          overflow: 'hidden',
        },

        // Typography
        '.font-numeric': {
          'font-family': 'var(--font-numbers)',
          'font-variant-numeric': 'tabular-nums',
        },

        // NB: btn-group styles are in index.css (need nested selectors)
      };
      addUtilities(customUtilities);
    },
  ],
};
