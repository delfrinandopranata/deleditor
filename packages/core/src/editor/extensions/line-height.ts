import { Extension } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    lineHeight: {
      /** Sets `lineHeight` (e.g. `'1.5'`) on every `paragraph`/`heading` block touched by the selection. */
      setLineHeight: (value: string) => ReturnType;
      /** Clears `lineHeight` from every `paragraph`/`heading` block touched by the selection. */
      unsetLineHeight: () => ReturnType;
    };
  }
}

/**
 * Adds a `lineHeight` attribute to the existing `paragraph`/`heading` nodes via
 * `addGlobalAttributes`, rather than redeclaring those node types.
 */
export const LineHeight = Extension.create({
  name: 'lineHeight',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) => {
              if (!attributes.lineHeight) return {};

              return { style: `line-height: ${attributes.lineHeight}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight:
        (value: string) =>
        ({ chain }) =>
          chain()
            .updateAttributes('paragraph', { lineHeight: value })
            .updateAttributes('heading', { lineHeight: value })
            .run(),
      unsetLineHeight:
        () =>
        ({ chain }) =>
          chain()
            .updateAttributes('paragraph', { lineHeight: null })
            .updateAttributes('heading', { lineHeight: null })
            .run(),
    };
  },
});
