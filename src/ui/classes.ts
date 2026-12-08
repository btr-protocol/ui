import { cn } from '../lib/cn';
import { TIP_BODY } from './InfoBox';

export const PAGE_DESC = 'text-sm text-fg-2 max-w-md';

export const SECTION_TITLE = 'flex items-center gap-2 text-fg-0 font-semibold';

export const MONO_META = 'font-mono text-xs text-fg-2';

/** A tip panel is as wide as its text (`w-fit`), never past the reading line (`READING_WIDTH`, 18rem) or the viewport
 *  (`PANEL_FIT`, 16px pad): a long tip wraps, nothing overflows. Literal classes so Tailwind sees them; `_` is a space. */
const TIP_FIT = 'w-fit max-w-[min(18rem,calc(100vw_-_16px))]';

export const TIP_PANEL_SM = cn(TIP_BODY, TIP_FIT, 'space-y-1');

export const TIP_PANEL_SM_RELAXED = cn(TIP_BODY, TIP_FIT, 'space-y-2');

export const TIP_PANEL_MD = cn(TIP_BODY, TIP_FIT, 'space-y-1');

export const TIP_PANEL_MD_PY = cn(TIP_BODY, TIP_FIT, 'space-y-1 py-1');

export const TIP_PANEL_LG = cn(TIP_BODY, TIP_FIT, 'space-y-1.5');
