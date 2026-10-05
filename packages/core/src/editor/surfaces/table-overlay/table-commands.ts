import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { CellSelection, rowIsHeader, TableMap } from '@tiptap/pm/tables';
import type { Editor } from '@tiptap/core';

import { clampRowHeight } from '@/editor/extensions/table';

const MAX_TABLE_COLS = 6;
const MAX_TABLE_ROWS = 12;

export type TipTapTableContext = {
  table: ProseMirrorNode;
  tablePos: number;
  rowIndex: number;
  colIndex: number;
  map: TableMap;
};

export const getTipTapTableContext = (editor: Editor): TipTapTableContext | null => {
  if (!editor?.state) return null;

  const { $from } = editor.state.selection;
  let tableDepth = -1;
  let cellDepth = -1;

  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const nodeName = $from.node(depth).type.name;

    if (nodeName === 'table' && tableDepth < 0) {
      tableDepth = depth;
    }

    if ((nodeName === 'tableCell' || nodeName === 'tableHeader') && cellDepth < 0) {
      cellDepth = depth;
    }
  }

  if (tableDepth < 0 || cellDepth < 0) return null;

  const table = $from.node(tableDepth);
  const tablePos = $from.before(tableDepth);
  const map = TableMap.get(table);
  const cellPos = $from.before(cellDepth) - tablePos - 1;
  const rect = map.findCell(cellPos);

  if (!rect) return null;

  return {
    table,
    tablePos,
    rowIndex: rect.top,
    colIndex: rect.left,
    map,
  };
};

const cellPlainText = (cell: ProseMirrorNode): string => {
  let text = '';

  cell.descendants((node) => {
    if (node.isText) {
      text += node.text ?? '';
    }
  });

  return text.trim();
};

const replaceTable = (
  editor: Editor,
  ctx: TipTapTableContext,
  nextRows: ProseMirrorNode[],
  focusRow: number,
  focusCol: number,
): void => {
  const nextTable = ctx.table.type.create(ctx.table.attrs, nextRows);
  const nextMap = TableMap.get(nextTable);
  const tr = editor.state.tr.replaceWith(
    ctx.tablePos,
    ctx.tablePos + ctx.table.nodeSize,
    nextTable,
  );
  const cellPos = ctx.tablePos + nextMap.positionAt(focusRow, focusCol, nextTable) + 1;

  editor.view.dispatch(
    tr.setSelection(CellSelection.create(tr.doc, cellPos)),
  );
};

export type TipTapTableMoveAvailability = {
  canMoveRowUp: boolean;
  canMoveRowDown: boolean;
  canMoveColumnLeft: boolean;
  canMoveColumnRight: boolean;
};

export const getTipTapTableMoveAvailability = (editor: Editor): TipTapTableMoveAvailability => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx) {
    return {
      canMoveRowUp: false,
      canMoveRowDown: false,
      canMoveColumnLeft: false,
      canMoveColumnRight: false,
    };
  }

  return {
    canMoveRowUp: ctx.rowIndex > 0,
    canMoveRowDown: ctx.rowIndex < ctx.table.childCount - 1,
    canMoveColumnLeft: ctx.colIndex > 0,
    canMoveColumnRight: ctx.colIndex < ctx.map.width - 1,
  };
};

const swapTableRows = (
  table: ProseMirrorNode,
  rowA: number,
  rowB: number,
): ProseMirrorNode[] => {
  const nextRows: ProseMirrorNode[] = [];

  for (let rowIndex = 0; rowIndex < table.childCount; rowIndex += 1) {
    if (rowIndex === rowA) {
      nextRows.push(table.child(rowB).copy(table.child(rowB).content));
    } else if (rowIndex === rowB) {
      nextRows.push(table.child(rowA).copy(table.child(rowA).content));
    } else {
      const row = table.child(rowIndex);

      nextRows.push(row.copy(row.content));
    }
  }

  return nextRows;
};

const swapTableColumns = (
  table: ProseMirrorNode,
  colA: number,
  colB: number,
): ProseMirrorNode[] => {
  const nextRows: ProseMirrorNode[] = [];

  for (let rowIndex = 0; rowIndex < table.childCount; rowIndex += 1) {
    const row = table.child(rowIndex);
    const cells: ProseMirrorNode[] = [];

    for (let col = 0; col < row.childCount; col += 1) {
      let sourceCol = col;

      if (col === colA) {
        sourceCol = colB;
      } else if (col === colB) {
        sourceCol = colA;
      }

      const cell = row.child(sourceCol);

      cells.push(cell.copy(cell.content));
    }

    nextRows.push(row.type.create(row.attrs, cells));
  }

  return nextRows;
};

export const copyTipTapTableRow = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.table.childCount >= MAX_TABLE_ROWS) return;

  const nextRows: ProseMirrorNode[] = [];

  for (let rowIndex = 0; rowIndex < ctx.table.childCount; rowIndex += 1) {
    const row = ctx.table.child(rowIndex);

    nextRows.push(row.copy(row.content));

    if (rowIndex === ctx.rowIndex) {
      nextRows.push(row.copy(row.content));
    }
  }

  replaceTable(editor, ctx, nextRows, ctx.rowIndex + 1, ctx.colIndex);
};

export const moveTipTapTableRowUp = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.rowIndex <= 0) return;

  const targetRow = ctx.rowIndex - 1;

  replaceTable(
    editor,
    ctx,
    swapTableRows(ctx.table, ctx.rowIndex, targetRow),
    targetRow,
    ctx.colIndex,
  );
};

export const moveTipTapTableRowDown = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.rowIndex >= ctx.table.childCount - 1) return;

  const targetRow = ctx.rowIndex + 1;

  replaceTable(
    editor,
    ctx,
    swapTableRows(ctx.table, ctx.rowIndex, targetRow),
    targetRow,
    ctx.colIndex,
  );
};

export const copyTipTapTableColumn = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.map.width >= MAX_TABLE_COLS) return;

  const nextRows: ProseMirrorNode[] = [];

  for (let rowIndex = 0; rowIndex < ctx.table.childCount; rowIndex += 1) {
    const row = ctx.table.child(rowIndex);
    const cells: ProseMirrorNode[] = [];

    for (let col = 0; col < row.childCount; col += 1) {
      const cell = row.child(col);

      cells.push(cell.copy(cell.content));

      if (col === ctx.colIndex) {
        cells.push(cell.copy(cell.content));
      }
    }

    nextRows.push(row.type.create(row.attrs, cells));
  }

  replaceTable(editor, ctx, nextRows, ctx.rowIndex, ctx.colIndex + 1);
};

export const moveTipTapTableColumnLeft = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.colIndex <= 0) return;

  const targetCol = ctx.colIndex - 1;

  replaceTable(
    editor,
    ctx,
    swapTableColumns(ctx.table, ctx.colIndex, targetCol),
    ctx.rowIndex,
    targetCol,
  );
};

export const moveTipTapTableColumnRight = (editor: Editor): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || ctx.colIndex >= ctx.map.width - 1) return;

  const targetCol = ctx.colIndex + 1;

  replaceTable(
    editor,
    ctx,
    swapTableColumns(ctx.table, ctx.colIndex, targetCol),
    ctx.rowIndex,
    targetCol,
  );
};

/** Sum of node sizes of every row before `rowIndex` - the offset from the table's own content start
 * to that row's position. */
const rowOffset = (table: ProseMirrorNode, rowIndex: number): number => (
  Array.from({ length: rowIndex }, (_unused, index) => table.child(index).nodeSize)
    .reduce((sum, size) => sum + size, 0)
);

/** Sets `rowIndex`'s stored `height` attribute, clamped by `clampRowHeight`. It is a MINIMUM, not a fixed
 * height - the drag handle in `TableOverlay` calls this on every pointer move. */
export const setTipTapTableRowHeight = (editor: Editor, rowIndex: number, height: number): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx || rowIndex < 0 || rowIndex >= ctx.table.childCount) return;

  const row = ctx.table.child(rowIndex);
  const clamped = clampRowHeight(height);

  if (row.attrs.height === clamped) return;

  const rowPos = ctx.tablePos + 1 + rowOffset(ctx.table, rowIndex);
  const tr = editor.state.tr.setNodeMarkup(rowPos, undefined, { ...row.attrs, height: clamped });

  editor.view.dispatch(tr);
};

/** Whether the row under the current selection is currently a header row (all `tableHeader` cells). */
export const isTableHeaderRow = (editor: Editor): boolean => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx) return false;

  return rowIsHeader(ctx.map, ctx.table, ctx.rowIndex);
};

export type MergeSplitAvailability = {
  canMerge: boolean;
  canSplit: boolean;
};

/** Dry-run checks via tiptap's `can()` - true only for a multi-cell selection (merge) or a spanning cell (split). */
export const getMergeSplitAvailability = (editor: Editor): MergeSplitAvailability => {
  if (!editor?.state) return { canMerge: false, canSplit: false };

  return {
    canMerge: editor.can().mergeCells(),
    canSplit: editor.can().splitCell(),
  };
};

export const sortTipTapTableColumn = (editor: Editor, direction: 'asc' | 'desc'): void => {
  const ctx = getTipTapTableContext(editor);

  if (!ctx) return;

  const bodyRowIndices: number[] = [];

  for (let rowIndex = 0; rowIndex < ctx.table.childCount; rowIndex += 1) {
    if (!rowIsHeader(ctx.map, ctx.table, rowIndex)) {
      bodyRowIndices.push(rowIndex);
    }
  }

  if (bodyRowIndices.length < 2) return;

  const sortedIndices = [...bodyRowIndices].sort((left, right) => {
    const leftText = cellPlainText(ctx.table.child(left).child(ctx.colIndex));
    const rightText = cellPlainText(ctx.table.child(right).child(ctx.colIndex));
    const compare = leftText.localeCompare(rightText, undefined, { sensitivity: 'base' });

    return direction === 'asc' ? compare : -compare;
  });

  if (sortedIndices.every((rowIndex, index) => rowIndex === bodyRowIndices[index])) {
    return;
  }

  const nextRows: ProseMirrorNode[] = [];

  for (let rowIndex = 0; rowIndex < ctx.table.childCount; rowIndex += 1) {
    if (rowIsHeader(ctx.map, ctx.table, rowIndex)) {
      const row = ctx.table.child(rowIndex);

      nextRows.push(row.copy(row.content));
    }
  }

  sortedIndices.forEach((rowIndex) => {
    const row = ctx.table.child(rowIndex);

    nextRows.push(row.copy(row.content));
  });

  const headerCount = nextRows.length - sortedIndices.length;

  replaceTable(editor, ctx, nextRows, headerCount, ctx.colIndex);
};
