import { type Editor, Extension } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

import { BUBBLE_PANEL_ATTRIBUTE } from '@/editor/utils/bubble-panel';

const BUBBLE_SELECTOR = '.tippy-box';
const BUBBLE_POPOVER_SELECTOR = '[data-radix-popper-content-wrapper]';
const ACTION_SELECTOR = 'button, [role="menuitem"], [type="submit"]';
const FIELD_SELECTOR = 'input, textarea, select';
const BUBBLE_OWNED_PANEL_SELECTOR = `[${BUBBLE_PANEL_ATTRIBUTE}]`;
const BUBBLE_TRIGGER_SELECTOR = `${BUBBLE_SELECTOR} [aria-controls]`;

interface BubbleAutoCloseState {
  isArmed: boolean;
  removeListeners: (() => void) | null;
}

/**
 * Per editor, not in `addStorage`: this is one module-level extension and Tiptap 2 builds its storage once per
 * extension instance, so every editor on the page would share one arm flag and one remover, and destroying one
 * editor would remove another's listeners while leaving its own attached to `document`.
 */
const stateByEditor = new WeakMap<Editor, BubbleAutoCloseState>();

/**
 * A Radix popover is portalled out of the bubble, so the only link back is the trigger's `aria-controls`
 * pointing at the popover content's id. A toolbar panel (colour, highlight, menus) is portalled to `document.body`
 * too, and carries `data-bubble-panel` instead when it was opened from the bubble. Any other Radix popper on the page (a modal's dropdown, a tooltip) is
 * not the bubble's and must not arm the extension.
 */
const isBubblePopover = (target: Element | null): boolean => {
  const contentId = target?.closest(BUBBLE_POPOVER_SELECTOR)?.querySelector('[id]')?.id;

  return Boolean(contentId)
    && Array.from(document.querySelectorAll(BUBBLE_TRIGGER_SELECTOR)).some(
      (trigger) => trigger.getAttribute('aria-controls') === contentId,
    );
};

/**
 * Closes the floating text toolbar once an action from it has been applied: the selection collapses to
 * its end, which the toolbar's own `shouldShow` reads as "nothing selected". Re-selecting text reopens it.
 *
 * A pointer press on a button or menu item inside the toolbar (or a popover opened from it) arms the
 * extension; the next document change disarms it and collapses a text selection. Any press elsewhere -
 * including the fixed formatting toolbar, whose actions must keep the selection - and any press on a text
 * field - or focus landing in one - disarms it without collapsing: typing into an image's width or height
 * changes the document too, and must not drop the node selection the bubble hangs from.
 */
export const BubbleAutoClose = Extension.create({
  name: 'bubbleAutoClose',
  onCreate() {
    const state: BubbleAutoCloseState = { isArmed: false, removeListeners: null };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const isInsideBubble = Boolean(target?.closest(BUBBLE_SELECTOR));
      const isInsidePopover = isBubblePopover(target) || Boolean(target?.closest(BUBBLE_OWNED_PANEL_SELECTOR));

      const isField = Boolean(target?.closest(FIELD_SELECTOR));
      const isAction = Boolean(target?.closest(ACTION_SELECTOR));

      state.isArmed = !isField && ((isInsideBubble && isAction) || (isInsidePopover && (isAction || state.isArmed)));
    };

    // The link icon arms the extension (it is a bubble button) and then moves focus into its popover's input
    // without another press on it, so the first typed character - which the link input applies as a live `setLink` -
    // would collapse the selection and unmount the input. Focus landing in a text field is the same signal
    // as a press on one.
    const handleFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest(FIELD_SELECTOR)) state.isArmed = false;
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    state.removeListeners = () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
    };
    stateByEditor.set(this.editor, state);
  },
  onTransaction({ transaction }) {
    const state = stateByEditor.get(this.editor);

    if (!state?.isArmed || !transaction.docChanged) return;

    state.isArmed = false;

    const { selection } = this.editor.state;

    if (!(selection instanceof TextSelection) || selection.empty) return;

    // Deferred: collapsing dispatches a transaction of its own, which must not nest inside this one.
    setTimeout(() => {
      if (this.editor.isDestroyed) return;

      this.editor.commands.setTextSelection(this.editor.state.selection.to);
    }, 0);
  },
  onDestroy() {
    stateByEditor.get(this.editor)?.removeListeners?.();
    stateByEditor.delete(this.editor);
  },
});
