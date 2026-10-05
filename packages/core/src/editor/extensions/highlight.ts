import { Mark, mergeAttributes } from '@tiptap/core';

export interface HighlightAttributes {
  color: string;
}

export interface HighlightOptions {
  HTMLAttributes: Record<string, any>;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlight: {
      /** Wraps the selection in a `<mark>` carrying the given background colour. */
      setHighlight: (attributes: HighlightAttributes) => ReturnType;
      /** Removes the highlight mark from the selection. */
      unsetHighlight: () => ReturnType;
    };
  }
}

/**
 * A background-colour highlight mark, stored as `attrs: { color }` and rendered as
 * `<mark style="background-color:...">` - the shape the renderer has to read to emit the same style server-side.
 */
export const Highlight = Mark.create<HighlightOptions>({
  name: 'highlight',

  addOptions() {
    return { HTMLAttributes: {} };
  },

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) =>
          element.style.backgroundColor ||
          element.getAttribute('data-color') ||
          null,
        renderHTML: (attributes) => {
          if (!attributes.color) return {};

          return { style: `background-color: ${attributes.color}` };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'mark' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'mark',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ];
  },

  addCommands() {
    return {
      setHighlight:
        (attributes: HighlightAttributes) =>
        ({ commands }) =>
          commands.setMark(this.name, attributes),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
