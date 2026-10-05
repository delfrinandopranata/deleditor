import { FC, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { Grid3x3 } from 'lucide-react';

import type { TableBorderOptions } from '@/editor/extensions/table-border';

import { OPTION_BUTTON_CLASS, PANEL_LABEL_CLASS } from './button-classes';
import ColorSwatchButton from './color-swatch-button';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarPopover, { KEEP_POPOVER_OPEN_ATTRIBUTE } from './toolbar-popover';

interface Props {
  editor: Editor;
  selectionTick: number;
}

interface WidthButtonProps {
  width: number;
  isApplied: boolean;
  onSelect: (width: number) => void;
}

const BorderWidthButton: FC<WidthButtonProps> = ({ width, isApplied, onSelect }) => {
  const handleClick = useCallback(() => onSelect(width), [onSelect, width]);

  return (
    <button
      type="button"
      onMouseDown={preventEditorChromeFocusSteal}
      onClick={handleClick}
      aria-current={isApplied}
      data-testid={`deleditor-toolbar-table-border-width-${width}`}
      className={OPTION_BUTTON_CLASS}
    >
      {`${width}px`}
    </button>
  );
};

/** The `TableBorder` extension's own options are the one list of colours and widths the editor and renderer share. */
const readTableBorderOptions = (editor: Editor): TableBorderOptions | null =>
  (editor.extensionManager.extensions.find((extension) => extension.name === 'tableBorder')?.options as TableBorderOptions | undefined) ?? null;

/**
 * Table border colour and width, for the table holding the cursor. Offered only while the cursor is in a table, and
 * only the colours and widths the `TableBorder` extension is configured with - anything else stored falls back to
 * its defaults, as it does in the rendered email. The panel stays open after a pick, so width and colour are set in
 * one visit.
 */
const TableBorderControl: FC<Props> = ({ editor, selectionTick }) => {
  const options = useMemo(() => readTableBorderOptions(editor), [editor]);

  const current = useMemo(() => {
    if (!options) return null;

    const attrs = editor.getAttributes('table');

    return {
      colour: options.colors.find((color) => color === attrs.borderColor) ?? options.defaultColor,
      widthPx: options.widths.find((width) => width === attrs.borderWidth) ?? options.defaultWidth,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, options, selectionTick]);

  const handleWidth = useCallback((width: number) => {
    editor.chain().focus().setTableBorder({ width }).run();
  }, [editor]);

  const handleColour = useCallback((color: string) => {
    editor.chain().focus().setTableBorder({ color }).run();
  }, [editor]);

  if (!options || !current) return null;

  return (
    <ToolbarPopover
      ariaLabel="Table borders"
      tooltip="Table borders"
      dataTestId="deleditor-toolbar-table-border"
      trigger={<Grid3x3 color="currentColor" width={13} height={13} strokeWidth={2.5} className="mly:shrink-0" />}
    >
      <div className="mly:flex mly:flex-col mly:gap-2" {...{ [KEEP_POPOVER_OPEN_ATTRIBUTE]: '' }}>
        <div className={PANEL_LABEL_CLASS}>Border width</div>
        <div className="mly:flex mly:gap-1">
          {options.widths.map((width) => (
            <BorderWidthButton key={width} width={width} isApplied={width === current.widthPx} onSelect={handleWidth} />
          ))}
        </div>
        <div className={PANEL_LABEL_CLASS}>Border colour</div>
        <div className="mly:flex mly:gap-2">
          {options.colors.map((color) => (
            <ColorSwatchButton
              key={color}
              color={color}
              ariaLabel={`Border colour ${color}`}
              isSelected={color === current.colour}
              onSelect={handleColour}
              dataTestId={`deleditor-toolbar-table-border-colour-${color}`}
            />
          ))}
        </div>
      </div>
    </ToolbarPopover>
  );
};

export default TableBorderControl;
