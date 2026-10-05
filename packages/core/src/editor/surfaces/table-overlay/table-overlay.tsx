'use client';

import type { Editor } from '@tiptap/core';
import { Ellipsis, Plus, Trash2 } from 'lucide-react';
import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/editor/components/ui/dropdown-menu';
import { cn } from '@/editor/utils/classname';

import {
  copyTipTapTableColumn,
  copyTipTapTableRow,
  getMergeSplitAvailability,
  getTipTapTableContext,
  getTipTapTableMoveAvailability,
  isTableHeaderRow,
  type MergeSplitAvailability,
  moveTipTapTableColumnLeft,
  moveTipTapTableColumnRight,
  moveTipTapTableRowDown,
  moveTipTapTableRowUp,
  setTipTapTableRowHeight,
  sortTipTapTableColumn,
} from './table-commands';
import {
  appendTipTapTableColumn,
  appendTipTapTableRow,
  deleteTipTapTable,
  isCursorInTipTapTable,
  measureTableChromeRects,
  type TableChromeRects,
} from './table-geometry';

type MenuItem = {
  id: string;
  label: string;
  isDanger?: boolean;
  isDisabled?: boolean;
  onSelect: () => void;
};

type GripKind = 'row' | 'column';

type RunCommand = (command: () => void, options?: { preserveSelection?: boolean }) => void;

const GRIP_ICON_SIZE = 10;

/**
 * The row grip is an 8px-wide capsule (`TABLE_ROW_GRIP_WIDTH_PX`) - the rotated 10px icon overflowed
 * it almost entirely, so the grip rendered as an unrecognisable colour speck instead of a legible
 * "⋮" control. The column grip is 20px wide and has room to spare, so only the row variant needs the
 * smaller icon.
 */
const ROW_GRIP_ICON_SIZE = 6;

const GRIP_TRIGGER_CLASS =
  'mly:flex mly:h-full mly:w-full mly:cursor-pointer mly:items-center mly:justify-center mly:rounded mly:border-0 mly:bg-blue-600 mly:p-0 mly:text-white mly:shadow-md mly:hover:bg-blue-700';

/** Focus must stay in the editor while the chrome is used, or the selection the command acts on is lost. */
export const preventEditorChromeFocusSteal = (event: MouseEvent | ReactPointerEvent) => {
  event.preventDefault();
};

interface TableGripMenuProps {
  editor: Editor;
  label: string;
  items: MenuItem[];
  dataTestId: string;
  side: 'bottom' | 'right';
  kind: GripKind;
  isOpen: boolean;
  style: CSSProperties;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * Opened by `onClick` on a controlled menu rather than Radix's own `pointerdown`: the trigger has to
 * `preventDefault` on `pointerdown` to keep focus in the editor, and Radix skips its handler for a
 * prevented event.
 */
const TableGripMenu = ({
  editor,
  label,
  items,
  dataTestId,
  side,
  kind,
  isOpen,
  style,
  onOpenChange,
}: TableGripMenuProps) => {
  const iconSize = kind === 'row' ? ROW_GRIP_ICON_SIZE : GRIP_ICON_SIZE;

  return (
    <div className="mly:pointer-events-auto mly:absolute mly:z-20" style={style}>
      <DropdownMenu modal={false} open={isOpen} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className={GRIP_TRIGGER_CLASS}
            onPointerDown={preventEditorChromeFocusSteal}
            onClick={() => onOpenChange(!isOpen)}
          >
            <span className={cn('mly:shrink-0', kind === 'row' && 'mly:rotate-90')}>
              <Ellipsis width={iconSize} height={iconSize} />
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          portal
          side={side}
          align="start"
          className="mly:z-200 mly:flex mly:min-w-[200px] mly:flex-col mly:gap-0.5"
          data-testid={dataTestId}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
        >
          {items.map((item) => (
            <DropdownMenuItem
              key={item.id}
              disabled={item.isDisabled}
              data-testid={`${dataTestId}-${item.id}`}
              className={cn(item.isDanger && 'mly:text-red-600')}
              onSelect={item.onSelect}
            >
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

const buildMergeSplitItems = (
  editor: Editor,
  availability: MergeSplitAvailability,
  runCommand: RunCommand,
): MenuItem[] => [
  {
    id: 'merge-cells',
    label: 'Merge cells',
    isDisabled: !availability.canMerge,
    onSelect: () => runCommand(() => editor.chain().focus().mergeCells().run(), { preserveSelection: true }),
  },
  {
    id: 'split-cell',
    label: 'Split cell',
    isDisabled: !availability.canSplit,
    onSelect: () => runCommand(() => editor.chain().focus().splitCell().run(), { preserveSelection: true }),
  },
];

const buildDeleteTableItem = (
  editor: Editor,
  lastTableAnchorRef: RefObject<number | null>,
  runCommand: RunCommand,
): MenuItem => ({
  id: 'delete-table',
  label: 'Delete table',
  isDanger: true,
  onSelect: () => runCommand(() => {
    deleteTipTapTable(editor, lastTableAnchorRef.current ?? editor.state.selection.from);
  }),
});

export interface TableOverlayProps {
  editor: Editor;
  /** The positioned ancestor the overlay's `absolute inset-0` is measured against. */
  containerRef: RefObject<HTMLElement | null>;
  disabled?: boolean;
}

/**
 * Row and column grips, add-row / add-column strips, a row-height handle and a delete button, drawn over
 * whichever table holds the cursor. Rendered next to the editor inside a `relative` frame, not inside the
 * document, so none of it is ever part of the stored content.
 */
export const TableOverlay = ({ editor, containerRef, disabled = false }: TableOverlayProps) => {
  const [inTable, setInTable] = useState(() => isCursorInTipTapTable(editor));
  const [rects, setRects] = useState<TableChromeRects | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [openMenu, setOpenMenu] = useState<GripKind | null>(null);
  const lastTableAnchorRef = useRef<number | null>(null);

  const syncLayout = useCallback(() => {
    const inTableNow = isCursorInTipTapTable(editor);

    setInTable(inTableNow);

    if (!inTableNow || !containerRef.current) {
      setRects(null);

      return;
    }

    lastTableAnchorRef.current = editor.state.selection.from;
    setRects(measureTableChromeRects(editor, containerRef.current));
  }, [containerRef, editor]);

  useEffect(() => {
    const bumpSelection = () => setSelectionVersion((current) => current + 1);

    syncLayout();
    editor.on('selectionUpdate', syncLayout);
    editor.on('selectionUpdate', bumpSelection);
    editor.on('transaction', syncLayout);
    window.addEventListener('resize', syncLayout);
    window.addEventListener('scroll', syncLayout, true);

    return () => {
      editor.off('selectionUpdate', syncLayout);
      editor.off('selectionUpdate', bumpSelection);
      editor.off('transaction', syncLayout);
      window.removeEventListener('resize', syncLayout);
      window.removeEventListener('scroll', syncLayout, true);
    };
  }, [editor, syncLayout]);

  const runCommand: RunCommand = useCallback((command, options = {}) => {
    const { preserveSelection = false } = options;
    const anchor = lastTableAnchorRef.current;

    /**
     * Merge/split need the CellSelection the drag or grip menu already produced - collapsing to
     * `lastTableAnchorRef` first (as every other row/column action does) leaves `mergeCells`/
     * `splitCell` nothing to act on, so they silently no-op even when the menu item is enabled.
     * `focus()` with no position argument keeps the current selection, so skipping the collapse
     * preserves it.
     */
    if (!preserveSelection && anchor != null) {
      editor.commands.setTextSelection(anchor);
    }

    editor.commands.focus();
    command();
    requestAnimationFrame(syncLayout);
  }, [editor, syncLayout]);

  const handleDeleteTable = useCallback(() => {
    const anchor = lastTableAnchorRef.current ?? editor.state.selection.from;

    editor.commands.focus();
    deleteTipTapTable(editor, anchor);
    lastTableAnchorRef.current = null;
    requestAnimationFrame(syncLayout);
  }, [editor, syncLayout]);

  /**
   * Row resizing has no native prosemirror-tables plugin (unlike column resizing), so the drag is
   * hand-rolled here with the same gesture shape: pointerdown on the border, window-level
   * pointermove/pointerup while dragging. `rowIndex` and `startHeight` are captured once at
   * pointerdown rather than re-derived on every move, since the drag can outlive the selection.
   */
  const rowResizeStateRef = useRef<{ rowIndex: number; startY: number; startHeight: number } | null>(null);

  const handleRowResizeMove = useCallback((event: PointerEvent) => {
    const dragState = rowResizeStateRef.current;

    if (!dragState) return;

    setTipTapTableRowHeight(editor, dragState.rowIndex, dragState.startHeight + (event.clientY - dragState.startY));
    syncLayout();
  }, [editor, syncLayout]);

  const handleRowResizeEnd = useCallback(() => {
    rowResizeStateRef.current = null;
    window.removeEventListener('pointermove', handleRowResizeMove);
    window.removeEventListener('pointerup', handleRowResizeEnd);
  }, [handleRowResizeMove]);

  const handleRowResizeStart = useCallback((event: ReactPointerEvent) => {
    preventEditorChromeFocusSteal(event);

    const ctx = getTipTapTableContext(editor);

    if (!ctx || !rects) return;

    rowResizeStateRef.current = {
      rowIndex: ctx.rowIndex,
      startY: event.clientY,
      startHeight: rects.rowHeight,
    };
    window.addEventListener('pointermove', handleRowResizeMove);
    window.addEventListener('pointerup', handleRowResizeEnd);
  }, [editor, rects, handleRowResizeMove, handleRowResizeEnd]);

  useEffect(() => () => {
    window.removeEventListener('pointermove', handleRowResizeMove);
    window.removeEventListener('pointerup', handleRowResizeEnd);
  }, [handleRowResizeMove, handleRowResizeEnd]);

  const moveAvailability = useMemo(
    () => getTipTapTableMoveAvailability(editor),
    // `selectionVersion` is the trigger: the editor instance is stable, its selection is not.
    [editor, selectionVersion],
  );

  const mergeSplitAvailability = useMemo(
    () => getMergeSplitAvailability(editor),
    // `selectionVersion` is the trigger: the editor instance is stable, its selection is not.
    [editor, selectionVersion],
  );

  const isHeaderRow = useMemo(
    () => isTableHeaderRow(editor),
    // `selectionVersion` is the trigger: the editor instance is stable, its selection is not.
    [editor, selectionVersion],
  );

  /**
   * `toggleHeaderRow` always mutates the table's literal row 0, regardless of which row the
   * cursor is in - so the toggle is only offered when the cursor is actually in row 0, to avoid
   * silently un/heading a different row than the one the user selected.
   */
  const isCursorInFirstRow = useMemo(
    () => getTipTapTableContext(editor)?.rowIndex === 0,
    // `selectionVersion` is the trigger: the editor instance is stable, its selection is not.
    [editor, selectionVersion],
  );

  const rowMenuItems: MenuItem[] = useMemo(() => {
    const items: MenuItem[] = [
      ...(isCursorInFirstRow ? [{
        id: 'toggle-header-row',
        label: isHeaderRow ? 'Unset header row' : 'Set as header row',
        onSelect: () => runCommand(() => editor.chain().focus().toggleHeaderRow().run()),
      }] : []),
      {
        id: 'insert-before',
        label: 'Insert before',
        onSelect: () => runCommand(() => editor.chain().focus().addRowBefore().run()),
      },
      {
        id: 'insert-after',
        label: 'Insert after',
        onSelect: () => runCommand(() => editor.chain().focus().addRowAfter().run()),
      },
    ];

    if (moveAvailability.canMoveRowUp) {
      items.push({
        id: 'move-up',
        label: 'Move up',
        onSelect: () => runCommand(() => moveTipTapTableRowUp(editor)),
      });
    }

    if (moveAvailability.canMoveRowDown) {
      items.push({
        id: 'move-down',
        label: 'Move down',
        onSelect: () => runCommand(() => moveTipTapTableRowDown(editor)),
      });
    }

    items.push(
      ...buildMergeSplitItems(editor, mergeSplitAvailability, runCommand),
      {
        id: 'copy-row',
        label: 'Copy row',
        onSelect: () => runCommand(() => copyTipTapTableRow(editor)),
      },
      {
        id: 'delete-row',
        label: 'Delete row',
        isDanger: true,
        onSelect: () => runCommand(() => editor.chain().focus().deleteRow().run()),
      },
      buildDeleteTableItem(editor, lastTableAnchorRef, runCommand),
    );

    return items;
  }, [
    editor,
    isCursorInFirstRow,
    isHeaderRow,
    mergeSplitAvailability,
    moveAvailability.canMoveRowDown,
    moveAvailability.canMoveRowUp,
    runCommand,
  ]);

  const columnMenuItems: MenuItem[] = useMemo(() => {
    const items: MenuItem[] = [
      {
        id: 'insert-before',
        label: 'Insert before',
        onSelect: () => runCommand(() => editor.chain().focus().addColumnBefore().run()),
      },
      {
        id: 'insert-after',
        label: 'Insert after',
        onSelect: () => runCommand(() => editor.chain().focus().addColumnAfter().run()),
      },
    ];

    if (moveAvailability.canMoveColumnLeft) {
      items.push({
        id: 'move-left',
        label: 'Move left',
        onSelect: () => runCommand(() => moveTipTapTableColumnLeft(editor)),
      });
    }

    if (moveAvailability.canMoveColumnRight) {
      items.push({
        id: 'move-right',
        label: 'Move right',
        onSelect: () => runCommand(() => moveTipTapTableColumnRight(editor)),
      });
    }

    items.push(
      ...buildMergeSplitItems(editor, mergeSplitAvailability, runCommand),
      {
        id: 'sort-asc',
        label: 'Sort ascending',
        onSelect: () => runCommand(() => sortTipTapTableColumn(editor, 'asc')),
      },
      {
        id: 'sort-desc',
        label: 'Sort descending',
        onSelect: () => runCommand(() => sortTipTapTableColumn(editor, 'desc')),
      },
      {
        id: 'copy-column',
        label: 'Copy column',
        onSelect: () => runCommand(() => copyTipTapTableColumn(editor)),
      },
      {
        id: 'delete-column',
        label: 'Delete column',
        isDanger: true,
        onSelect: () => runCommand(() => editor.chain().focus().deleteColumn().run()),
      },
      buildDeleteTableItem(editor, lastTableAnchorRef, runCommand),
    );

    return items;
  }, [
    editor,
    mergeSplitAvailability,
    moveAvailability.canMoveColumnLeft,
    moveAvailability.canMoveColumnRight,
    runCommand,
  ]);

  if (!inTable || disabled || !rects) {
    return null;
  }

  return (
    <div
      className="mly:pointer-events-none mly:absolute mly:inset-0 mly:overflow-visible"
      contentEditable={false}
      data-testid="table-overlay"
    >
      <TableGripMenu
        editor={editor}
        label="Row actions"
        dataTestId="table-row-menu"
        side="right"
        kind="row"
        items={rowMenuItems}
        isOpen={openMenu === 'row'}
        onOpenChange={(isOpen) => setOpenMenu(isOpen ? 'row' : null)}
        style={{
          top: rects.rowGrip.top,
          left: rects.rowGrip.left,
          width: rects.rowGrip.width,
          height: rects.rowGrip.height,
        }}
      />
      <TableGripMenu
        editor={editor}
        label="Column actions"
        dataTestId="table-column-menu"
        side="bottom"
        kind="column"
        items={columnMenuItems}
        isOpen={openMenu === 'column'}
        onOpenChange={(isOpen) => setOpenMenu(isOpen ? 'column' : null)}
        style={{
          top: rects.columnGrip.top,
          left: rects.columnGrip.left,
          width: rects.columnGrip.width,
          height: rects.columnGrip.height,
        }}
      />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize row height"
        data-testid="table-row-resize-handle"
        className="mly:pointer-events-auto mly:absolute mly:cursor-row-resize"
        style={{
          top: rects.rowResizeHandle.top,
          left: rects.rowResizeHandle.left,
          width: rects.rowResizeHandle.width,
          height: rects.rowResizeHandle.height,
        }}
        onPointerDown={handleRowResizeStart}
      />
      <button
        type="button"
        aria-label="Delete table"
        data-testid="table-delete"
        className="mly:pointer-events-auto mly:absolute mly:flex mly:items-center mly:justify-center mly:rounded-lg mly:bg-white mly:text-red-600 mly:shadow-md mly:hover:bg-gray-100"
        style={{
          top: rects.deleteTable.top,
          left: rects.deleteTable.left,
          width: rects.deleteTable.width,
          height: rects.deleteTable.height,
        }}
        onPointerDown={preventEditorChromeFocusSteal}
        onClick={handleDeleteTable}
      >
        <Trash2 width={16} height={16} />
      </button>
      <button
        type="button"
        aria-label="Add row"
        data-testid="table-add-row"
        className="mly:pointer-events-auto mly:absolute mly:flex mly:h-8 mly:items-center mly:justify-center mly:rounded-lg mly:bg-gray-100 mly:text-gray-900 mly:hover:bg-gray-200"
        style={{
          top: rects.addRow.top,
          left: rects.addRow.left,
          width: rects.addRow.width,
        }}
        onPointerDown={preventEditorChromeFocusSteal}
        onClick={() => runCommand(() => appendTipTapTableRow(editor))}
      >
        <Plus width={16} height={16} />
      </button>
      <button
        type="button"
        aria-label="Add column"
        data-testid="table-add-column"
        className="mly:pointer-events-auto mly:absolute mly:flex mly:w-8 mly:items-center mly:justify-center mly:rounded-lg mly:bg-gray-100 mly:text-gray-900 mly:hover:bg-gray-200"
        style={{
          top: rects.addColumn.top,
          left: rects.addColumn.left,
          height: rects.addColumn.height,
        }}
        onPointerDown={preventEditorChromeFocusSteal}
        onClick={() => runCommand(() => appendTipTapTableColumn(editor))}
      >
        <Plus width={16} height={16} />
      </button>
    </div>
  );
};
