import { useEffect } from 'react';
import type { Editor, EditorEvents } from '@tiptap/core';

export interface SelectionRange {
  from: number;
  to: number;
}

/**
 * Keeps a captured `{from,to}` range valid across doc changes made while a popover panel is open (the realistic
 * case is an async image upload finishing mid-edit) - every doc-changing transaction remaps both ends through its
 * own `mapping`, the same technique ProseMirror itself uses to keep decorations valid across edits. Shared by every
 * panel whose input takes real focus and so cannot trust the live selection.
 */
export const useMappedRange = (editor: Editor, rangeRef: { current: SelectionRange }): void => {
  useEffect(() => {
    const handleTransaction = ({ transaction }: EditorEvents['transaction']) => {
      if (!transaction.docChanged) return;

      rangeRef.current = {
        from: transaction.mapping.map(rangeRef.current.from),
        to: transaction.mapping.map(rangeRef.current.to),
      };
    };

    editor.on('transaction', handleTransaction);

    return () => {
      editor.off('transaction', handleTransaction);
    };
  }, [editor, rangeRef]);
};

/** Clamps a (possibly mapped) captured range to the current doc size and normalises ordering. */
export const clampRange = (editor: Editor, range: SelectionRange): SelectionRange => {
  const maxPos = editor.state.doc.content.size;
  const from = Math.min(Math.max(range.from, 0), maxPos);
  const to = Math.min(Math.max(range.to, 0), maxPos);

  return { from: Math.min(from, to), to: Math.max(from, to) };
};
