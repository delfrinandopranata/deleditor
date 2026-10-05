import { Extension } from '@tiptap/core';
import { Mark } from '@tiptap/pm/model';

export enum TextCaseMode {
  Sentence = 'sentence',
  Lower = 'lower',
  Upper = 'upper',
  Title = 'title',
  Toggle = 'toggle',
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textCase: {
      /** Applies one of the five text-case transforms to the current selection. */
      setTextCase: (mode: TextCaseMode) => ReturnType;
    };
  }
}

// `\S+` needs no `u` flag - dropping it keeps the build on the current TS target. `charAt(0)` stays
// code-unit based either way, so this does not claim astral-plane correctness on the first character.
const titleCase = (text: string) => text.replace(/\S+/g, (word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`);

// `\p{L}` requires the `u` flag, which the current TS target rejects - iterate code points instead
// and detect a letter by comparing case-folded forms.
const toggleCase = (text: string) => Array.from(text).map((char) => {
  if (char.toUpperCase() === char.toLowerCase()) return char;

  return char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
}).join('');

// Per-node transforms: each depends only on its own node's text, so they need no state carried
// in from a previous node and can run node-by-node without ever touching a joined string.
const NODE_TRANSFORM: Record<Exclude<TextCaseMode, TextCaseMode.Sentence>, (text: string) => string> = {
  [TextCaseMode.Lower]: (text) => text.toLowerCase(),
  [TextCaseMode.Upper]: (text) => text.toUpperCase(),
  [TextCaseMode.Title]: titleCase,
  [TextCaseMode.Toggle]: toggleCase,
};

// A sentence boundary is `.`, `!` or `?` followed by whitespace; the char after that whitespace
// starts a new sentence. The very first letter of the WHOLE selection is a sentence start too.
// Unlike the other modes this one needs to know, at the start of a node, whether an earlier node
// just crossed a sentence boundary - so it takes and returns that one boolean rather than the
// whole joined string, letting the caller thread it from node to node.
const sentenceCaseNode = (text: string, startsSentence: boolean) => {
  const chars = Array.from(text);
  let capitaliseNext = startsSentence;

  const result = chars.map((char, index) => {
    if (['.', '!', '?'].includes(char) && /\s/.test(chars[index + 1] ?? '')) {
      capitaliseNext = true;

      return char;
    }

    if (char.toUpperCase() === char.toLowerCase()) return char;

    const next = capitaliseNext ? char.toUpperCase() : char.toLowerCase();

    capitaliseNext = false;

    return next;
  }).join('');

  return { text: result, endsSentence: capitaliseNext };
};

/**
 * Applies a text-case transform to the selection by replacing each touched text node's content
 * in place, keeping each node's own marks (bold, link, ...) on the replacement node.
 *
 * Unicode case mapping does NOT preserve length ('Straße'.toUpperCase() === 'STRASSE', ligatures
 * expand, some code points change count) - so every node is transformed on its OWN text, never by
 * joining the selection into one string and slicing the result back out by the ORIGINAL node
 * lengths, which would misalign after the first node whose length changes and can drop characters
 * or produce an empty slice.
 *
 * Sentence case is the one mode that needs cross-node context, since a sentence boundary can fall
 * in an earlier node. It carries only a single boolean ("does the next letter start a sentence")
 * threaded through the walk - not the reconstituted string - so it stays per-node like the rest.
 *
 * Replacements are applied from LAST to FIRST: replacing a later range never shifts the positions
 * of ranges before it, so an earlier node's length change (which the other modes can produce) can
 * never invalidate a range this loop has not reached yet.
 */
export const Capitalise = Extension.create({
  name: 'capitalise',

  addCommands() {
    return {
      setTextCase: (mode: TextCaseMode) => ({ tr, state, dispatch }) => {
        const { from, to, empty } = state.selection;

        if (empty) return false;

        const nodes: { from: number; to: number; text: string; marks: readonly Mark[] }[] = [];

        state.doc.nodesBetween(from, to, (node, pos) => {
          if (!node.isText || !node.text) return;

          const nodeFrom = Math.max(pos, from);
          const nodeTo = Math.min(pos + node.nodeSize, to);

          if (nodeFrom >= nodeTo) return;

          nodes.push({
            from: nodeFrom,
            to: nodeTo,
            text: node.text.slice(nodeFrom - pos, nodeTo - pos),
            marks: node.marks,
          });
        });

        if (!nodes.length) return false;

        let startsSentence = true;
        const replacements = nodes.map(({ from: nodeFrom, to: nodeTo, text, marks }) => {
          if (mode !== TextCaseMode.Sentence) {
            return { from: nodeFrom, to: nodeTo, text: NODE_TRANSFORM[mode](text), marks };
          }

          const { text: next, endsSentence } = sentenceCaseNode(text, startsSentence);

          startsSentence = endsSentence;

          return { from: nodeFrom, to: nodeTo, text: next, marks };
        });

        const hasChange = replacements.some(({ text }, index) => text !== nodes[index].text);

        if (!hasChange) return false;
        if (!dispatch) return true;

        // `forEach`, not `map`/`reduce`: each iteration mutates the shared ProseMirror `tr` in
        // place and produces no value of its own to accumulate. Applied LAST to FIRST so that a
        // node whose replacement text is a different length never shifts a range this loop has
        // not reached yet - only ranges already processed sit after the edited position.
        [...replacements].reverse().forEach(({ from: rangeFrom, to: rangeTo, text, marks }) => {
          tr.replaceWith(rangeFrom, rangeTo, state.schema.text(text, marks));
        });

        return true;
      },
    };
  },
});
