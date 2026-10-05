import { FC, useCallback, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Table } from 'lucide-react';

import { cn } from '@/editor/utils/classname';

import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarPopover from './toolbar-popover';

interface Props {
  editor: Editor;
}

interface GridSize {
  rows: number;
  columns: number;
}

/** 8 x 8 covers every table an email column can hold: ten columns would already fall under the column width floor. */
export const TABLE_PICKER_ROWS = 8;
export const TABLE_PICKER_COLUMNS = 8;

const DEFAULT_HOVER: GridSize = { rows: 3, columns: 3 };

interface CellProps {
  row: number;
  column: number;
  isInside: boolean;
  onHover: (size: GridSize) => void;
  onPick: (size: GridSize) => void;
}

const TablePickerCell: FC<CellProps> = ({ row, column, isInside, onHover, onPick }) => {
  const size = useMemo(() => ({ rows: row, columns: column }), [row, column]);
  const handleHover = useCallback(() => onHover(size), [onHover, size]);
  const handlePick = useCallback(() => onPick(size), [onPick, size]);

  return (
    <button
      type="button"
      aria-label={`Insert ${row} by ${column} table`}
      data-testid={`deleditor-toolbar-table-cell-${row}-${column}`}
      onMouseDown={preventEditorChromeFocusSteal}
      onMouseEnter={handleHover}
      onFocus={handleHover}
      onClick={handlePick}
      className={cn(
        'mly:h-5 mly:w-5 mly:rounded-xs mly:border mly:p-0',
        isInside ? 'mly:border-gray-900 mly:bg-gray-200' : 'mly:border-gray-300 mly:bg-white',
      )}
    />
  );
};

/**
 * Insert table: a rows x columns grid instead of a fixed 3 x 3. Hovering or focusing a cell previews the size,
 * clicking it inserts that many rows and columns with a header row, and the popover closes through
 * `ToolbarPopover`'s own click-to-close.
 */
const TableInsertControl: FC<Props> = ({ editor }) => {
  const [hover, setHover] = useState<GridSize>(DEFAULT_HOVER);

  const rowNumbers = useMemo(() => Array.from({ length: TABLE_PICKER_ROWS }, (_, index) => index + 1), []);
  const columnNumbers = useMemo(() => Array.from({ length: TABLE_PICKER_COLUMNS }, (_, index) => index + 1), []);

  const handlePick = useCallback(({ rows, columns }: GridSize) => {
    editor.chain().focus().insertTable({ rows, cols: columns, withHeaderRow: true }).run();
  }, [editor]);

  return (
    <ToolbarPopover
      ariaLabel="Insert table"
      tooltip="Insert table"
      dataTestId="deleditor-toolbar-table"
      trigger={<Table color="currentColor" width={13} height={13} strokeWidth={2.5} className="mly:shrink-0" />}
    >
      <div className="mly:flex mly:flex-col mly:gap-2" data-testid="deleditor-toolbar-table-picker">
        <div className="mly:flex mly:flex-col mly:gap-0.5">
          {rowNumbers.map((row) => (
            <div key={row} className="mly:flex mly:gap-0.5">
              {columnNumbers.map((column) => (
                <TablePickerCell
                  key={column}
                  row={row}
                  column={column}
                  isInside={row <= hover.rows && column <= hover.columns}
                  onHover={setHover}
                  onPick={handlePick}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mly:text-center mly:text-xs mly:text-gray-500" data-testid="deleditor-toolbar-table-picker-size">
          {`${hover.rows} x ${hover.columns}`}
        </div>
      </div>
    </ToolbarPopover>
  );
};

export default TableInsertControl;
