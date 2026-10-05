import { Extension, type Editor as TiptapEditor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface RetainedRange {
  from: number;
  to: number;
}

export const RETAINED_SELECTION_KEY = new PluginKey<RetainedRange | null>('retainedSelection');

/** Shows (`range`) or hides (`null`) the retained selection. */
export const setRetainedSelection = (editor: TiptapEditor, range: RetainedRange | null): void => {
  editor.view.dispatch(editor.state.tr.setMeta(RETAINED_SELECTION_KEY, range));
};

/**
 * Keeps a range visibly selected while focus sits in a toolbar input (the colour HEX field): the
 * browser drops its native selection paint the moment the editor blurs, so the author loses sight
 * of which text a typed colour will hit. The range is passed in via a transaction meta
 * (`{ from, to }` to show, `null` to hide) and mapped through document changes.
 */
export const RetainedSelection = Extension.create({
  name: 'retainedSelection',

  addProseMirrorPlugins() {
    return [
      new Plugin<RetainedRange | null>({
        key: RETAINED_SELECTION_KEY,
        state: {
          init: (): RetainedRange | null => null,
          apply: (transaction, range) => {
            const next = transaction.getMeta(RETAINED_SELECTION_KEY);

            if (next !== undefined) return next;

            return range ? { from: transaction.mapping.map(range.from), to: transaction.mapping.map(range.to) } : null;
          },
        },
        props: {
          decorations: (state) => {
            const range = RETAINED_SELECTION_KEY.getState(state);

            if (!range || range.from >= range.to) return null;

            return DecorationSet.create(state.doc, [
              Decoration.inline(range.from, range.to, { class: 'mly-retained-selection' }),
            ]);
          },
        },
      }),
    ];
  },
});

