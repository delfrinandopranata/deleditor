import { BUBBLE_PANEL_ATTRIBUTE } from '@/editor/utils/bubble-panel';

export { BUBBLE_PANEL_ATTRIBUTE };

/** The element the text bubble renders inside the tippy content; Tiptap listens for presses on it. */
const BUBBLE_ELEMENT_SELECTOR = '.tippy-content > *';

const FIELD_SELECTOR = 'input, textarea, select';

/** The bubble a control lives in, or null for the fixed toolbar. */
export const findBubble = (trigger: HTMLElement | null): HTMLElement | null =>
  trigger?.closest<HTMLElement>(BUBBLE_ELEMENT_SELECTOR) ?? null;

/**
 * A panel is portalled to `document.body`, outside the bubble, so focusing a field in it makes the editor blur
 * with a `relatedTarget` Tiptap's `BubbleMenu` does not recognise, and the bubble (and the panel) would hide.
 * Tiptap skips one blur after a press on its own element; replaying that press when a field is pressed keeps it.
 */
export const holdBubbleOpen = (bubble: HTMLElement | null, target: EventTarget): void => {
  if (!bubble || !(target instanceof Element) || !target.closest(FIELD_SELECTOR)) return;

  bubble.dispatchEvent(new MouseEvent('mousedown'));
};
