import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface TableBorderOptions {
  /** Colours an author may pick. Anything else stored falls back to `defaultColor`. */
  colors: string[];
  defaultColor: string;
  /** Widths in px an author may pick. Anything else stored falls back to `defaultWidth`. */
  widths: number[];
  defaultWidth: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tableBorder: {
      /** Sets the border colour and/or width (px) of the table holding the cursor. */
      setTableBorder: (border: { color?: string; width?: number }) => ReturnType;
    };
  }
}

/**
 * Per-table border colour and width, stored as `borderColor` / `borderWidth` on the `table` node.
 * The renderer has to write them onto every cell; in the editor they reach the cells through
 * two CSS variables on the table wrapper (`--mly-table-border-color`, `--mly-table-border-width`), set by a node
 * decoration - the resizable table's node view builds its DOM once and would not pick up a changed attribute on
 * its own.
 *
 * Stored values are untrusted once they reach the email HTML, so anything off-list falls back to the default.
 * Email HTML cannot reference a CSS custom property, so the allowed literals are options the renderer can share.
 */
export const TableBorder = Extension.create<TableBorderOptions>({
  name: 'tableBorder',

  addOptions() {
    return {
      colors: ['#6b7280', '#374151', '#111827'],
      defaultColor: '#6b7280',
      widths: [1, 2, 3],
      defaultWidth: 1,
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: ['table'],
        attributes: {
          borderColor: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-border-color'),
            renderHTML: (attributes) =>
              attributes.borderColor
                ? { 'data-border-color': attributes.borderColor }
                : {},
          },
          borderWidth: {
            default: null,
            parseHTML: (element) =>
              Number(element.getAttribute('data-border-width')) || null,
            renderHTML: (attributes) =>
              attributes.borderWidth
                ? { 'data-border-width': attributes.borderWidth }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setTableBorder:
        ({ color, width }) =>
        ({ commands }) =>
          commands.updateAttributes('table', {
            ...(color === undefined ? {} : { borderColor: color }),
            ...(width === undefined ? {} : { borderWidth: width }),
          }),
    };
  },

  addProseMirrorPlugins() {
    const { colors, defaultColor, widths, defaultWidth } = this.options;

    return [
      new Plugin({
        key: new PluginKey('tableBorder'),
        props: {
          decorations: (state) => {
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'table') return true;

              const color =
                colors.find((option) => option === node.attrs.borderColor) ??
                defaultColor;
              const width =
                widths.find((option) => option === node.attrs.borderWidth) ??
                defaultWidth;

              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  style: `--mly-table-border-color: ${color}; --mly-table-border-width: ${width}px;`,
                })
              );

              return false;
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
