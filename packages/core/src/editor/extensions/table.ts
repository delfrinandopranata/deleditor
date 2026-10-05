import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';

import { TableTrailingParagraph } from '@/editor/extensions/table-trailing-paragraph';

/**
 * A stored row height is a floor, not a fixed height, so neither the editor nor
 * the rendered email ever clips a row whose content is taller than the value.
 */
export const MIN_ROW_HEIGHT_PX = 36;
export const MAX_ROW_HEIGHT_PX = 600;

export const clampRowHeight = (value: number): number =>
  Math.min(MAX_ROW_HEIGHT_PX, Math.max(MIN_ROW_HEIGHT_PX, value));

/** The floor a column can be dragged to, shared by `<td>` and `<th>`. */
export const MIN_CELL_WIDTH_PX = 80;

/**
 * Row resizing has no built-in prosemirror-tables plugin the way column
 * resizing does, so the height it produces is kept as an ordinary node
 * attribute and rendered as `min-height`.
 */
export const TableRowWithHeight = TableRow.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      height: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.style.height || element.getAttribute('height');
          const parsed = raw ? parseInt(raw, 10) : NaN;

          return Number.isFinite(parsed) ? clampRowHeight(parsed) : null;
        },
        renderHTML: (attributes: { height?: number | null }) =>
          attributes.height
            ? { style: `min-height: ${attributes.height}px;` }
            : {},
      },
    };
  },
});

/**
 * Tables are opt-in rather than part of `DeleditorKit`: they pull in
 * prosemirror-tables, which most emails never need.
 *
 * The cell-selection styling these depend on is compiled into the package
 * stylesheet, so importing `deleditor/style.css` is all that is required —
 * there is no separate stylesheet to remember.
 */
export const createTableExtensions = () => [
  Table.configure({ resizable: true, lastColumnResizable: true }),
  TableRowWithHeight,
  // `<th>` and `<td>` must agree on the floor. The table is `table-layout:
  // fixed`, but the `<colgroup>` Tiptap emits sets only `min-width`, so a
  // column's real width is influenced by its cells' own min-width.
  TableHeader.configure({
    HTMLAttributes: { style: `min-width: ${MIN_CELL_WIDTH_PX}px;` },
  }),
  TableCell.configure({
    HTMLAttributes: { style: `min-width: ${MIN_CELL_WIDTH_PX}px;` },
  }),
  TableTrailingParagraph,
];
