import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface TableTrailingParagraphOptions {
  /** @default 'table' */
  tableName: string;
}

/**
 * Keeps a paragraph after a table that ends the document, so the caret always
 * has somewhere to go below it.
 */
export const TableTrailingParagraph =
  Extension.create<TableTrailingParagraphOptions>({
    name: 'tableTrailingParagraph',

    addOptions() {
      return { tableName: 'table' };
    },

    addProseMirrorPlugins() {
      const { tableName } = this.options;

      return [
        new Plugin({
          key: new PluginKey('tableTrailingParagraph'),
          appendTransaction: (transactions, _oldState, newState) => {
            // Without this the plugin also answers selection-only transactions,
            // appending a paragraph — and so reporting a document change — when
            // the reader has merely clicked.
            if (!transactions.some((transaction) => transaction.docChanged)) {
              return null;
            }

            const { doc, tr, schema } = newState;

            if (doc.lastChild?.type.name !== tableName) return null;

            const paragraph = schema.nodes.paragraph;
            if (!paragraph) return null;

            return tr.insert(doc.content.size, paragraph.create());
          },
        }),
      ];
    },
  });
