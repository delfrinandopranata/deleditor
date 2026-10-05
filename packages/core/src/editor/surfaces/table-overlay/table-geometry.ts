import { findParentNode } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import type { Editor } from '@tiptap/core';

/** Vertical capsule on the active cell’s left border. */
export const TABLE_ROW_GRIP_WIDTH_PX = 8;
export const TABLE_ROW_GRIP_HEIGHT_PX = 20;

/** Horizontal capsule on the active column header’s top edge. */
export const TABLE_COL_GRIP_WIDTH_PX = 20;
export const TABLE_COL_GRIP_HEIGHT_PX = 8;

export const TABLE_GRIP_GAP_PX = 2;

/** Draggable strip straddling a row's bottom border - same gesture shape as the native column
 * resize border prosemirror-tables already draws. */
export const TABLE_ROW_RESIZE_HANDLE_HEIGHT_PX = 6;

export const isCursorInTipTapTable = (editor: Editor): boolean => editor.isActive('table');

export interface TableChromeRects {
  rowGrip: { top: number; left: number; width: number; height: number };
  columnGrip: { top: number; left: number; width: number; height: number };
  addRow: { top: number; left: number; width: number };
  addColumn: { top: number; left: number; height: number };
  deleteTable: { top: number; left: number; width: number; height: number };
  rowResizeHandle: { top: number; left: number; width: number; height: number };
  /** Current rendered height of the active row - the drag start height for row resizing. */
  rowHeight: number;
}

const relativeRect = (
  rect: DOMRect,
  container: DOMRect,
  scrollTop: number,
  scrollLeft: number,
) => ({
  top: rect.top - container.top + scrollTop,
  left: rect.left - container.left + scrollLeft,
  width: rect.width,
  height: rect.height,
});

/**
 * Row ⋯ vertical pill on the active row's left; column ⋯ horizontal pill on the header's top centre.
 */
export const measureTableChromeRects = (
  editor: Editor,
  containerEl: HTMLElement,
): TableChromeRects | null => {
  const { from } = editor.state.selection;
  const domAtPos = editor.view.domAtPos(from);
  let node = domAtPos.node as HTMLElement | Text;

  if (node.nodeType === Node.TEXT_NODE) {
    node = node.parentElement as HTMLElement;
  }

  if (!(node instanceof HTMLElement)) return null;

  const cell = node.closest('td, th');

  if (!cell || !(cell instanceof HTMLTableCellElement)) return null;

  const row = cell.closest('tr');
  const table = cell.closest('table');

  if (!row || !table) return null;

  const tableWrapper = table.closest('.tableWrapper') ?? table;
  const container = containerEl.getBoundingClientRect();
  const scrollTop = containerEl.scrollTop;
  const scrollLeft = containerEl.scrollLeft;

  const cellRect = relativeRect(cell.getBoundingClientRect(), container, scrollTop, scrollLeft);
  const rowRect = relativeRect(row.getBoundingClientRect(), container, scrollTop, scrollLeft);
  const layoutRect = relativeRect(
    tableWrapper.getBoundingClientRect(),
    container,
    scrollTop,
    scrollLeft,
  );
  const headerRow = table.querySelector('tr');
  const headerCell = headerRow?.cells[cell.cellIndex] ?? cell;
  const headerRect = relativeRect(
    headerCell.getBoundingClientRect(),
    container,
    scrollTop,
    scrollLeft,
  );

  // Column: centered on header top edge, sitting just above the border.
  const columnGripTop = headerRect.top - TABLE_COL_GRIP_HEIGHT_PX - TABLE_GRIP_GAP_PX;
  const columnGripLeft = headerRect.left + headerRect.width / 2 - TABLE_COL_GRIP_WIDTH_PX / 2;

  // Row: centered on active cell left edge; first column stays inside the cell so it is not clipped.
  const isFirstColumn = cell.cellIndex === 0;
  const rowGripLeft = isFirstColumn
    ? cellRect.left + TABLE_GRIP_GAP_PX
    : cellRect.left - TABLE_ROW_GRIP_WIDTH_PX - TABLE_GRIP_GAP_PX;
  const rowGripTop = cellRect.top + cellRect.height / 2 - TABLE_ROW_GRIP_HEIGHT_PX / 2;

  const deleteTableSize = 32;

  return {
    rowGrip: {
      top: rowGripTop,
      left: rowGripLeft,
      width: TABLE_ROW_GRIP_WIDTH_PX,
      height: TABLE_ROW_GRIP_HEIGHT_PX,
    },
    columnGrip: {
      top: Math.max(TABLE_GRIP_GAP_PX, columnGripTop),
      left: columnGripLeft,
      width: TABLE_COL_GRIP_WIDTH_PX,
      height: TABLE_COL_GRIP_HEIGHT_PX,
    },
    addRow: {
      top: layoutRect.top + layoutRect.height + 4,
      left: layoutRect.left,
      width: layoutRect.width,
    },
    addColumn: {
      top: layoutRect.top,
      left: layoutRect.left + layoutRect.width + 4,
      height: layoutRect.height,
    },
    deleteTable: {
      top: Math.max(TABLE_GRIP_GAP_PX, layoutRect.top - deleteTableSize - 4),
      left: layoutRect.left + layoutRect.width - deleteTableSize,
      width: deleteTableSize,
      height: deleteTableSize,
    },
    rowResizeHandle: {
      top: rowRect.top + rowRect.height - TABLE_ROW_RESIZE_HANDLE_HEIGHT_PX / 2,
      left: layoutRect.left,
      width: layoutRect.width,
      height: TABLE_ROW_RESIZE_HANDLE_HEIGHT_PX,
    },
    rowHeight: rowRect.height,
  };
};

/** Move selection to the bottom-right cell so addRowAfter / addColumnAfter append at the table edge. */
export const focusTableAppendCorner = (editor: Editor): boolean => {
  const tableMatch = findParentNode((node) => node.type.name === 'table')(editor.state.selection);

  if (!tableMatch) return false;

  const { node: table, pos: tablePos } = tableMatch;
  const map = TableMap.get(table);
  const lastRow = map.height - 1;
  const lastCol = map.width - 1;
  const cellPos = tablePos + map.positionAt(lastRow, lastCol, table) + 1;

  editor.view.dispatch(
    editor.state.tr.setSelection(
      CellSelection.create(editor.state.doc, cellPos),
    ),
  );

  return true;
};

export const appendTipTapTableRow = (editor: Editor): void => {
  if (!focusTableAppendCorner(editor)) return;

  editor.chain().focus().addRowAfter().run();
};

export const appendTipTapTableColumn = (editor: Editor): void => {
  if (!focusTableAppendCorner(editor)) return;

  editor.chain().focus().addColumnAfter().run();
};

/** Removes the table containing `anchorPos`, even when editor focus moved to overlay chrome. */
export const deleteTipTapTable = (editor: Editor, anchorPos?: number): boolean => {
  const docSize = editor.state.doc.content.size;
  const pos = Math.max(1, Math.min(anchorPos ?? editor.state.selection.from, docSize - 1));
  const selection = TextSelection.create(editor.state.doc, pos);
  const tableMatch = findParentNode((node) => node.type.name === 'table')(selection);

  if (!tableMatch) return false;

  const { node, pos: tablePos } = tableMatch;
  const tr = editor.state.tr.delete(tablePos, tablePos + node.nodeSize);
  const nextPos = Math.min(tablePos, Math.max(1, tr.doc.content.size - 1));

  tr.setSelection(TextSelection.create(tr.doc, nextPos));
  editor.view.dispatch(tr);

  return true;
};
