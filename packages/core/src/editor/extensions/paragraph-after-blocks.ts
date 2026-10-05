import { combineTransactionSteps, Extension, getChangedRanges } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface ParagraphAfterBlocksOptions {
  /**
   * Non-text blocks with nothing to type into. Text holders (section, column, blockquote, lists, footer) are left
   * out: the author can already click inside them. `isBlock` below keeps an inline image out of the `image` entry.
   */
  blocks: string[];
}

export const DEFAULT_NON_TEXT_BLOCKS = [
  'button',
  'spacer',
  'logo',
  'linkCard',
  'columns',
  'image',
  'horizontalRule',
  'htmlCodeBlock',
  'table',
];

interface PlacedNode {
  node: PmNode;
  pos: number;
}

/** The outermost blocks a change put in whole, last one only: a lone insert, or the end of an inserted preset. */
const lastInsertedBlock = (
  doc: PmNode,
  from: number,
  to: number
): PlacedNode | null => {
  let last: PlacedNode | null = null;

  doc.nodesBetween(from, to, (node, pos) => {
    const isWhole = pos >= from && pos + node.nodeSize <= to;

    if (isWhole && node.isBlock) last = { node, pos };

    return !isWhole;
  });

  return last;
};

/**
 * Puts an empty paragraph under a non-text block the author just added - or one ending the email - when nothing
 * typeable follows it, so there is always somewhere to continue. Blocks already sitting together are left alone
 * (a preset's image above its spacer, a saved email's divider above a button): only what a change inserted,
 * and the document's last block, are looked at, so existing layout never gains blank lines.
 * Only user-driven doc changes qualify: a transaction with `addToHistory: false` is programmatic (content seeding,
 * normalisation), and a host that folds the editor's first report into its dirty baseline would otherwise see a
 * false "unsaved changes". Appends only what is missing, so the follow-up pass settles at once.
 */
export const ParagraphAfterBlocks = Extension.create<ParagraphAfterBlocksOptions>({
  name: 'paragraphAfterBlocks',

  addOptions() {
    return { blocks: DEFAULT_NON_TEXT_BLOCKS };
  },

  addProseMirrorPlugins() {
    const nonTextBlocks = new Set(this.options.blocks);

    return [
      new Plugin({
        key: new PluginKey('paragraphAfterBlocks'),
        appendTransaction: (transactions, oldState, newState) => {
          const isUserEdit = transactions.some(
            (tr) => tr.docChanged && tr.getMeta('addToHistory') !== false
          );

          if (!isUserEdit) return null;

          const { doc, schema } = newState;
          const paragraphType = schema.nodes.paragraph;
          const inserted = getChangedRanges(
            combineTransactionSteps(oldState.doc, [...transactions])
          ).map(({ newRange }) =>
            lastInsertedBlock(doc, newRange.from, newRange.to)
          );
          const lastBlock = doc.lastChild
            ? {
                node: doc.lastChild,
                pos: doc.content.size - doc.lastChild.nodeSize,
              }
            : null;

          const insertPositions = [...inserted, lastBlock]
            .filter(
              (placed): placed is PlacedNode =>
                placed !== null && nonTextBlocks.has(placed.node.type.name)
            )
            .filter(({ pos }) => {
              const $pos = doc.resolve(pos);
              const nextIndex = $pos.index() + 1;
              const next = $pos.parent.maybeChild(nextIndex);
              // Any text holder counts (a paragraph, heading, list, quote): only another non-text block leaves no way down.
              const hasTextBelow =
                next !== null && !nonTextBlocks.has(next.type.name);

              return (
                !hasTextBelow &&
                $pos.parent.canReplaceWith(nextIndex, nextIndex, paragraphType)
              );
            })
            .map(({ node, pos }) => pos + node.nodeSize);

          if (insertPositions.length === 0) return null;

          // Highest first, so each insert leaves the positions still to come untouched.
          return [...new Set(insertPositions)]
            .sort((a, b) => b - a)
            .reduce(
              (tr, at) => tr.insert(at, paragraphType.create()),
              newState.tr
            );
        },
      }),
    ];
  },
});
