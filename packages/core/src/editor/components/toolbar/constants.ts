/**
 * Toolbar constants - font sizes, line spacing steps and the default swatches. Values are the attribute strings
 * the extensions store (e.g. `'14px'`, `'1.5'`), so they are used verbatim as command arguments, never re-parsed.
 */

export const FONT_SIZE_OPTIONS = ['12px', '14px', '16px', '18px', '20px', '24px', '30px', '36px'];

export const LINE_HEIGHT_OPTIONS = ['1', '1.15', '1.5', '1.75', '2'];

export type TextAlignOption = 'left' | 'center' | 'right' | 'justify';

export type TextDirectionOption = 'ltr' | 'rtl';

export type BlockTypeOption = 'paragraph' | 'h1' | 'h2' | 'h3';

export interface ColorSwatch {
  /** Used in the swatch's accessible name, so it must say what the colour is. */
  name: string;
  color: string;
}

/** Neutral defaults for the text colour picker; a host with a brand palette passes its own. */
export const DEFAULT_TEXT_SWATCHES: readonly ColorSwatch[] = [
  { name: 'Black', color: '#000000' },
  { name: 'Dark grey', color: '#4B5563' },
  { name: 'Grey', color: '#9CA3AF' },
  { name: 'White', color: '#FFFFFF' },
  { name: 'Red', color: '#DC2626' },
  { name: 'Orange', color: '#EA580C' },
  { name: 'Yellow', color: '#CA8A04' },
  { name: 'Green', color: '#16A34A' },
  { name: 'Teal', color: '#0D9488' },
  { name: 'Blue', color: '#2563EB' },
  { name: 'Purple', color: '#7C3AED' },
  { name: 'Pink', color: '#DB2777' },
];

/**
 * Light pastels, so a highlighted run of black body text stays clearly legible against a white email background.
 */
export const DEFAULT_HIGHLIGHT_PRESETS: readonly ColorSwatch[] = [
  { name: 'Yellow', color: '#FEF9C3' },
  { name: 'Green', color: '#DCFCE7' },
  { name: 'Blue', color: '#DBEAFE' },
  { name: 'Pink', color: '#FCE7F3' },
  { name: 'Orange', color: '#FFEDD5' },
  { name: 'Purple', color: '#EDE9FE' },
];

/**
 * Space below an image, in whole pixels. 32 is the renderer's own default margin under an image row, so choosing
 * it and leaving the control untouched render the same; 0 stacks images flush.
 */
export const DEFAULT_IMAGE_GAP_PX = 32;

export const DEFAULT_IMAGE_GAP_OPTIONS_PX: readonly number[] = [0, 8, 16, DEFAULT_IMAGE_GAP_PX];
