import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';

/**
 * Increments on every `selectionUpdate`/`transaction` the editor emits, so a toolbar control
 * that reads `editor.isActive(...)`/`editor.getAttributes(...)` inside a `useMemo` keyed on this
 * value re-evaluates on every selection or document change, not just on its own re-render.
 */
export const useEditorSelectionTick = (editor: Editor | null): number => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!editor) return undefined;

    const handleChange = () => setTick((current) => current + 1);

    editor.on('selectionUpdate', handleChange);
    editor.on('transaction', handleChange);

    return () => {
      editor.off('selectionUpdate', handleChange);
      editor.off('transaction', handleChange);
    };
  }, [editor]);

  return tick;
};
