import { FC, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { UnfoldVertical } from 'lucide-react';

import { OPTION_BUTTON_CLASS } from './button-classes';
import { LINE_HEIGHT_OPTIONS } from './constants';
import ToolbarPopover from './toolbar-popover';

interface Props {
  editor: Editor;
  selectionTick: number;
}

const FALLBACK_LINE_HEIGHT_LABEL = '1.5';

/**
 * Line spacing - a plain icon button (no chevron) opening a spacing list, bound to `setLineHeight` on the current
 * block. A block with no explicit value takes the theme's, so the list opens with a "Default" row that clears the
 * attribute; the tooltip and label show the RENDERED line height at the cursor (computed line-height over font
 * size) when the block carries no explicit value.
 */
const LineHeightControl: FC<Props> = ({ editor, selectionTick }) => {
  const { explicit, currentLabel } = useMemo(() => {
    const blockAttrs = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph');
    const explicitValue = (blockAttrs.lineHeight as string | undefined) ?? null;

    if (explicitValue) return { explicit: explicitValue, currentLabel: explicitValue };

    const { node } = editor.view.domAtPos(editor.state.selection.from);
    const element = node instanceof Element ? node : node.parentElement;
    const style = element ? window.getComputedStyle(element) : null;
    const ratio = style ? parseFloat(style.lineHeight) / parseFloat(style.fontSize) : NaN;

    return {
      explicit: null,
      currentLabel: Number.isFinite(ratio) && ratio > 0 ? String(Math.round(ratio * 100) / 100) : FALLBACK_LINE_HEIGHT_LABEL,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, selectionTick]);

  const handleSelect = useCallback((value: string | null) => {
    const chain = editor.chain().focus();

    if (value === null) chain.unsetLineHeight().run();
    else chain.setLineHeight(value).run();
  }, [editor]);

  const options = useMemo(
    () => [
      { value: null, label: 'Default', testId: 'default' },
      ...LINE_HEIGHT_OPTIONS.map((value) => ({ value, label: value, testId: value })),
    ],
    [],
  );

  return (
    <ToolbarPopover
      ariaLabel={`Line spacing, currently ${currentLabel}`}
      tooltip={`Line spacing (${currentLabel})`}
      dataTestId="deleditor-toolbar-line-height"
      trigger={<UnfoldVertical color="currentColor" width={11} height={11} strokeWidth={2.5} />}
    >
      <div className="mly:flex mly:flex-col mly:gap-0.5">
        {options.map(({ value, label, testId }) => {
          const handleClick = () => handleSelect(value);

          return (
            <button
              key={testId}
              type="button"
              onClick={handleClick}
              aria-current={value === explicit}
              data-testid={`deleditor-toolbar-line-height-item-${testId}`}
              className={OPTION_BUTTON_CLASS}
            >
              {label}
            </button>
          );
        })}
      </div>
    </ToolbarPopover>
  );
};

export default LineHeightControl;
