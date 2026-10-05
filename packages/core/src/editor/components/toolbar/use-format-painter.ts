import { useCallback, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';

/**
 * The marks the painter copies. Link is deliberately absent (a pasted-over link would turn the target
 * into the source's destination), as are strike and code.
 */
const PAINTED_MARKS = ['bold', 'italic', 'underline', 'highlight'] as const;

/** Keys whose own keyup ends a shortcut chord (Ctrl + Z) and carries no selection gesture. */
const MODIFIER_KEYS = new Set(['Control', 'Meta', 'Alt']);

interface ICapturedFormat {
  /** The range the format was copied from, so the source selection itself is never mistaken for a target. */
  source: { from: number; to: number };
  marks: { name: string; attrs: Record<string, unknown> }[];
  /** Text colour and font size, the two attributes the `textStyle` mark carries. */
  textStyleAttrs: { color: string | null; fontSize: string | null };
  /** Only attributes actually captured - never a key holding `undefined`. */
  blockAttrs: Record<string, unknown>;
}

interface IFormatPainter {
  isActive: boolean;
  toggle: () => void;
}

/**
 * Format painter. First click captures the caret's bold / italic / underline / highlight marks, the
 * `textStyle` colour and font size, and the current block's `textAlign`/`lineHeight`, held in this hook's own
 * state (never written to the document). The next COMPLETED selection the user makes applies it, REPLACING those
 * marks on the target (a mark the source lacks is removed from it), and releases; a second click or Escape
 * before that happens cancels instead.
 *
 * "Completed" means the gesture that produced the selection has finished - a mouse drag's
 * `mouseup`, or a keyboard shift-arrow selection's `keyup` - not the first `selectionUpdate` a
 * drag fires while the selection is still growing. Listening on `selectionUpdate` applied the
 * format to the first character of a drag and immediately unsubscribed, leaving the rest of the
 * drag unformatted. A double or triple click is also covered
 * when the browser selects after `mouseup` - see `handleSelectionUpdate` in the effect below.
 */
export const useFormatPainter = (editor: Editor | null): IFormatPainter => {
  const [captured, setCaptured] = useState<ICapturedFormat | null>(null);

  const captureFromSelection = useCallback((): ICapturedFormat => {
    const { selection } = editor!.state;
    // `$from.marks()` on a range reads the character BEFORE it (a double-clicked word's leading space), so a
    // non-empty source takes the marks of the first character inside the range instead.
    const sourceMarks = selection.empty ? selection.$from.marks() : (selection.$from.nodeAfter?.marks ?? []);
    const marks = sourceMarks
      .filter((mark) => (PAINTED_MARKS as readonly string[]).includes(mark.type.name))
      .map((mark) => ({ name: mark.type.name, attrs: mark.attrs }));
    const { color, fontSize } = editor!.getAttributes('textStyle');
    const rawBlockAttrs = editor!.isActive('heading') ? editor!.getAttributes('heading') : editor!.getAttributes('paragraph');
    // `Object.entries` + `filter`, not an unconditional literal - a block attribute the
    // caret's own block never set (`null` - both `textAlign`'s and `lineHeight`'s own
    // `default:`, or `undefined` if the attribute does not exist on that node type at all) must
    // not become a key in `blockAttrs`, or `applyFormat` resets it on the target block even
    // though the user never touched it.
    const blockAttrs = Object.fromEntries(
      Object.entries({ textAlign: rawBlockAttrs.textAlign, lineHeight: rawBlockAttrs.lineHeight })
        .filter(([, value]) => value !== undefined && value !== null),
    );

    return {
      source: { from: selection.from, to: selection.to },
      marks,
      textStyleAttrs: { color: color ?? null, fontSize: fontSize ?? null },
      blockAttrs,
    };
  }, [editor]);

  const applyFormat = useCallback((format: ICapturedFormat) => {
    if (!editor) return;

    const baseChain = editor.chain().focus();
    // `reduce`, not a loop: each step returns the same chain builder with one more command
    // queued, so the final accumulated chain is executed once via `.run()`.
    const chainWithMarks = PAINTED_MARKS.reduce((chain, name) => {
      const captured = format.marks.find((mark) => mark.name === name);

      return captured ? chain.setMark(name, captured.attrs) : chain.unsetMark(name);
    }, baseChain);
    const hasTextStyle = format.textStyleAttrs.color !== null || format.textStyleAttrs.fontSize !== null;
    const chainWithTextStyle = hasTextStyle
      ? chainWithMarks.setMark('textStyle', format.textStyleAttrs)
      : chainWithMarks.unsetMark('textStyle');
    const chainWithBlockAttrs = Object.keys(format.blockAttrs).length
      ? chainWithTextStyle.updateAttributes('paragraph', format.blockAttrs).updateAttributes('heading', format.blockAttrs)
      : chainWithTextStyle;

    chainWithBlockAttrs.run();
  }, [editor]);

  const toggle = useCallback(() => {
    if (!editor) return;

    if (captured) {
      setCaptured(null);

      return;
    }

    setCaptured(captureFromSelection());
  }, [editor, captured, captureFromSelection]);

  useEffect(() => {
    if (!editor || !captured) return undefined;

    const commitIfSelected = () => {
      const { empty, from, to } = editor.state.selection;

      if (empty || (from === captured.source.from && to === captured.source.to)) return;

      applyFormat(captured);
      setCaptured(null);
    };

    const dom = editor.view.dom;

    /**
     * A double or triple click selects its word or paragraph on the browser's own schedule, so the editor's
     * selection can still be the old caret when `mouseup` fires. After a pointer press has been released the
     * next `selectionUpdate` is therefore that click's selection and is applied too. A key press clears the
     * state, so a shift-arrow selection still waits for its `keyup` instead of applying on the first character.
     */
    const pointer = { isReleased: false };

    const handleMouseDown = () => {
      pointer.isReleased = false;
    };

    const handleMouseUp = () => {
      pointer.isReleased = true;
      commitIfSelected();
    };

    const handleKeyDown = () => {
      pointer.isReleased = false;
    };

    // A shortcut chord (undo / redo on Ctrl + Z) changes the selection programmatically and must not apply.
    // Releasing the modifier itself (ctrlKey already false) is the tail of that chord, not a selection gesture.
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || MODIFIER_KEYS.has(event.key)) return;

      commitIfSelected();
    };

    // Only the first selection after a release can be that click's own: later ones (undo, `setContent`, a
    // toolbar command) are programmatic, and an empty one is the caret a first click of a double click leaves.
    const handleSelectionUpdate = () => {
      if (!pointer.isReleased) return;

      pointer.isReleased = false;
      commitIfSelected();
    };

    // The Escape is used up here: left to bubble, the drawer or modal holding the editor closes on its `window`
    // listener and the author loses their edits for a key they pressed to drop the painter.
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      event.preventDefault();
      event.stopPropagation();
      setCaptured(null);
    };

    dom.addEventListener('mousedown', handleMouseDown);
    dom.addEventListener('mouseup', handleMouseUp);
    dom.addEventListener('keydown', handleKeyDown);
    dom.addEventListener('keyup', handleKeyUp);
    document.addEventListener('keydown', cancelOnEscape);
    editor.on('selectionUpdate', handleSelectionUpdate);

    return () => {
      dom.removeEventListener('mousedown', handleMouseDown);
      dom.removeEventListener('mouseup', handleMouseUp);
      dom.removeEventListener('keydown', handleKeyDown);
      dom.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('keydown', cancelOnEscape);
      editor.off('selectionUpdate', handleSelectionUpdate);
    };
  }, [editor, captured, applyFormat]);

  return { isActive: captured !== null, toggle };
};

export default useFormatPainter;
