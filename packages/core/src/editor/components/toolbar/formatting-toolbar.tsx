import type { JSX, ReactNode } from 'react';
import type { Editor } from '@tiptap/core';

import { cn } from '@/editor/utils/classname';

import { GROUP_CLASS, TOOLBAR_ROW_CLASS } from './button-classes';
import type { ColorSwatch } from './constants';
import CapitaliseButton from './capitalise-button';
import {
  AlignMenu,
  BlockTypeMenu,
  ClearFormattingButton,
  InsertColumnsButton,
  LinkControl,
  ListButtons,
  MarkButton,
  TextColorControl,
  TextDirectionButton,
} from './core-controls';
import FontSizeControl from './font-size-control';
import FormatPainterButton from './format-painter-button';
import HighlightControl from './highlight-control';
import ImageSpacingControl from './image-spacing-control';
import LineHeightControl from './line-height-control';
import TableBorderControl from './table-border-control';
import TableInsertControl from './table-insert-control';
import { ToolbarTooltipProvider } from './toolbar-tooltip';
import { useEditorSelectionTick } from './use-editor-selection-tick';

export type ToolbarControl =
  | 'fontSize' | 'lineHeight' | 'bold' | 'italic' | 'underline' | 'strike'
  | 'textColor' | 'highlight' | 'textCase' | 'formatPainter' | 'align'
  | 'link' | 'list' | 'table' | 'tableBorder' | 'imageSpacing';

export interface FormattingToolbarProps {
  /** @tiptap/core Editor */
  editor: Editor;
  className?: string;
  /** Controls hidden entirely. Names match the control keys below. */
  disabledControls?: ToolbarControl[];
  /** Swatches the text-colour picker offers. Its free hex field is always available. */
  textColorSwatches?: readonly ColorSwatch[];
  /** The highlight picker's one-click preset row. */
  highlightPresets?: readonly ColorSwatch[];
  /** Swatches in the highlight picker's grid, below the presets. */
  highlightSwatches?: readonly ColorSwatch[];
  /**
   * Gaps the image-spacing control offers, in whole pixels. Any whole value the
   * renderer accepts is allowed here — these are only what the control puts on
   * offer.
   */
  imageGaps?: readonly number[];
  /** What an image with no stored gap is shown as. */
  defaultImageGap?: number;
}

/**
 * The editor's formatting toolbar. Turn off the editor's own menu bar (`config.hasMenuBar: false`) when using it; the
 * text bubble keeps its stock controls unless the host swaps them for these same controls.
 *
 * Three grey-pill groups in one wrapping row: block and typography; character marks, lists, clear formatting,
 * colours and the format painter; then the inserts (table, columns, link). Block type is the one control that is
 * always present, along with clear formatting - neither has a key in `ToolbarControl`. Every other choice-set opens
 * a panel from a flat icon button.
 *
 * `tableBorder` and `imageSpacing` appear only while the cursor is in a table or an image is selected, and only if
 * the editor has the extension that provides the command. Text direction travels with `align`, and the columns
 * button appears only if the editor registers a columns block.
 *
 * The bar carries no sticky positioning, background or padding of its own - a host that wants it pinned to the top
 * of a scroller passes that in `className`.
 */
export function FormattingToolbar({
  editor,
  className,
  disabledControls = [],
  textColorSwatches,
  highlightPresets,
  highlightSwatches,
  imageGaps,
  defaultImageGap,
}: FormattingToolbarProps): JSX.Element {
  const selectionTick = useEditorSelectionTick(editor);

  const isShown = (control: ToolbarControl) => !disabledControls.includes(control);
  const { commands } = editor;
  const hasTableBorder = isShown('tableBorder') && 'setTableBorder' in commands && editor.isActive('table');
  const hasImageSpacing = isShown('imageSpacing') && 'setImageGap' in commands && editor.isActive('image');
  const shared = { editor, selectionTick };

  const groups: ReactNode[][] = [
    [
      <BlockTypeMenu key="blockType" {...shared} />,
      isShown('fontSize') && <FontSizeControl key="fontSize" {...shared} />,
      isShown('textCase') && <CapitaliseButton key="textCase" {...shared} />,
      isShown('align') && <AlignMenu key="align" {...shared} />,
      isShown('lineHeight') && <LineHeightControl key="lineHeight" {...shared} />,
      isShown('align') && <TextDirectionButton key="direction" {...shared} />,
    ],
    [
      isShown('bold') && <MarkButton key="bold" mark="bold" {...shared} />,
      isShown('italic') && <MarkButton key="italic" mark="italic" {...shared} />,
      isShown('underline') && <MarkButton key="underline" mark="underline" {...shared} />,
      isShown('strike') && <MarkButton key="strike" mark="strike" {...shared} />,
      isShown('list') && <ListButtons key="list" {...shared} />,
      <ClearFormattingButton key="clear" editor={editor} />,
      isShown('textColor') && (
        <TextColorControl key="textColor" {...shared} swatches={textColorSwatches} />
      ),
      isShown('highlight') && (
        <HighlightControl
          key="highlight"
          {...shared}
          presets={highlightPresets}
          swatches={highlightSwatches}
        />
      ),
      isShown('formatPainter') && <FormatPainterButton key="formatPainter" editor={editor} />,
    ],
    [
      isShown('table') && <TableInsertControl key="table" editor={editor} />,
      hasTableBorder && <TableBorderControl key="tableBorder" {...shared} />,
      'setColumns' in commands && <InsertColumnsButton key="columns" editor={editor} />,
      isShown('link') && <LinkControl key="link" {...shared} />,
      hasImageSpacing && (
        <ImageSpacingControl
          key="imageSpacing"
          {...shared}
          gaps={imageGaps}
          defaultGap={defaultImageGap}
        />
      ),
    ],
  ];

  return (
    <ToolbarTooltipProvider>
      <div className={cn(TOOLBAR_ROW_CLASS, className)} data-testid="deleditor-formatting-toolbar">
        {groups.map((controls, index) => {
          const shown = controls.filter(Boolean);

          return shown.length > 0 && <div key={index} className={GROUP_CLASS}>{shown}</div>;
        })}
      </div>
    </ToolbarTooltipProvider>
  );
}
