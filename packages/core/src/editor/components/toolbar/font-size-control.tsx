import { FC, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';

import { MENU_TRIGGER_CLASS, OPTION_BUTTON_CLASS } from './button-classes';
import { FONT_SIZE_OPTIONS } from './constants';
import ToolbarPopover from './toolbar-popover';

interface Props {
  editor: Editor;
  /** Bumped on every selection/transaction so the current size re-reads. */
  selectionTick: number;
}

const FALLBACK_FONT_SIZE_LABEL = '16';

/** Marks the word-boundary scan: leaf nodes (variables) count as one non-space character so offsets stay 1:1. */
const LEAF_CHAR = '￼';

/**
 * Font size - the trigger shows only the current numeric size (`16`), no chevron (clicking the number opens the
 * panel, same as every other trigger in this bar). The unit stays out of the trigger face and lives only in the
 * tooltip/aria-label. Bound to `setFontSize`.
 *
 * The label is the RENDERED size at the cursor: an explicit `fontSize` mark wins, otherwise the computed style, so
 * body text and headings each show what they really render at. With no text selected, a choice applies to the word
 * at the cursor; on whitespace it does nothing, so the label never changes unless the text does.
 */
const FontSizeControl: FC<Props> = ({ editor, selectionTick }) => {
  const currentLabel = useMemo(() => {
    const markSize = parseFloat((editor.getAttributes('textStyle').fontSize as string | undefined) ?? '');

    if (!Number.isNaN(markSize)) return String(markSize);

    const { from, to, empty } = editor.state.selection;
    const { node } = editor.view.domAtPos(empty ? from : Math.min(from + 1, to));
    const element = node instanceof Element ? node : node.parentElement;
    const renderedSize = element ? Math.round(parseFloat(window.getComputedStyle(element).fontSize)) : NaN;

    return Number.isNaN(renderedSize) ? FALLBACK_FONT_SIZE_LABEL : String(renderedSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, selectionTick]);

  const handleSelect = useCallback((size: string) => {
    const { empty, $from } = editor.state.selection;

    if (!empty) {
      editor.chain().focus().setFontSize(size).run();

      return;
    }

    // A gap cursor sits between blocks: its parent is the document, whose text offsets do not line up with positions.
    if (!$from.parent.isTextblock) return;

    const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, LEAF_CHAR);
    const offset = $from.parentOffset;
    const isWordChar = (index: number) => index >= 0 && index < text.length && /\S/.test(text[index]);
    const wordOffset = isWordChar(offset) ? offset : offset - 1;

    if (!isWordChar(wordOffset)) return;

    const start = text.slice(0, wordOffset).search(/\S*$/);
    const end = wordOffset + text.slice(wordOffset).search(/\s|$/);
    const blockStart = $from.start();
    const caret = editor.state.selection.from;

    // The word is selected only to carry the mark; the collapsed caret goes back where it was so the bubble menu stays closed.
    editor.chain().focus().setTextSelection({ from: blockStart + start, to: blockStart + end }).setFontSize(size)
      .setTextSelection(caret).run();
  }, [editor]);

  return (
    <ToolbarPopover
      ariaLabel={`Font size, currently ${currentLabel} pixels`}
      tooltip={`Font size (${currentLabel}px)`}
      dataTestId="deleditor-toolbar-font-size"
      triggerBaseClassName={MENU_TRIGGER_CLASS}
      trigger={<span className="mly:text-xs mly:font-medium mly:text-gray-900">{currentLabel}</span>}
    >
      <div className="mly:flex mly:flex-col mly:gap-0.5">
        {FONT_SIZE_OPTIONS.map((size) => {
          const isApplied = size === `${currentLabel}px`;
          const handleClick = () => handleSelect(size);

          return (
            <button
              key={size}
              type="button"
              onClick={handleClick}
              aria-current={isApplied}
              data-testid={`deleditor-toolbar-font-size-item-${size}`}
              className={OPTION_BUTTON_CLASS}
            >
              {size}
            </button>
          );
        })}
      </div>
    </ToolbarPopover>
  );
};

export default FontSizeControl;
