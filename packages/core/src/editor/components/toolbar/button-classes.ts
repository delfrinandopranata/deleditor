/**
 * The toolbar's chrome - grey-pill button groups in the look the text bubble's own buttons use, built from the
 * package's `mly:` utilities. Every control renders through these so the bar reads as one system. `cn` knows the
 * `mly` prefix, so a `className` passed to a control merges instead of stacking.
 */
const BUTTON_BASE = [
  'mly:flex mly:h-7 mly:shrink-0 mly:items-center mly:justify-center mly:rounded-md mly:p-1 mly:transition-colors',
  'mly:border-0 mly:bg-transparent mly:text-gray-900 mly:hover:bg-gray-200',
  'mly:focus-visible:outline-hidden mly:focus-visible:relative mly:focus-visible:z-10',
  'mly:focus-visible:ring-2 mly:focus-visible:ring-gray-400 mly:focus-visible:ring-offset-2',
  'mly:disabled:cursor-not-allowed mly:disabled:opacity-50',
  'mly:data-[state=true]:bg-white mly:data-[state=true]:shadow-xs',
].join(' ');

export const BUTTON_CLASS = `${BUTTON_BASE} mly:w-7`;

/** Auto-width variant, for a trigger whose face is text (the font size) rather than a square icon. */
export const MENU_TRIGGER_CLASS = `${BUTTON_BASE} mly:min-w-7 mly:gap-1 mly:px-1.5`;

/** Text-glyph child class, for controls with no icon. */
export const BUTTON_GLYPH_CLASS = 'mly:text-xs mly:font-medium mly:text-gray-900';

/** One row in an option list inside a panel (font size, line spacing, border width, image gap). */
export const OPTION_BUTTON_CLASS = [
  'mly:rounded-sm mly:border-0 mly:bg-transparent mly:px-2 mly:py-1 mly:text-left mly:text-sm',
  'mly:aria-[current=true]:bg-gray-100 mly:aria-[current=true]:font-medium mly:aria-[current=true]:text-gray-950',
  'mly:text-gray-700 mly:hover:bg-gray-100',
].join(' ');

/** A small muted caption inside a panel. */
export const PANEL_LABEL_CLASS = 'mly:text-xs mly:text-gray-500';

/** One grey pill group; wraps its own contents if the bar wraps. */
export const GROUP_CLASS = 'mly:flex mly:flex-wrap mly:items-center mly:gap-1 mly:rounded-md mly:bg-soft-gray mly:p-1';

/** The toolbar's single row of pill groups, wrapping naturally in a narrow editor. */
export const TOOLBAR_ROW_CLASS = 'mly:flex mly:flex-wrap mly:items-center mly:gap-3';
