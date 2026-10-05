import { FC } from 'react';
import type { Editor } from '@tiptap/core';
import { PaintRoller } from 'lucide-react';

import { BUTTON_CLASS } from './button-classes';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarTooltip from './toolbar-tooltip';
import { useFormatPainter } from './use-format-painter';

interface Props {
  editor: Editor;
}

/** Format painter toggle, bound to `useFormatPainter`. */
const FormatPainterButton: FC<Props> = ({ editor }) => {
  const { isActive, toggle } = useFormatPainter(editor);

  return (
    <ToolbarTooltip content="Format painter">
      <button
        type="button"
        onMouseDown={preventEditorChromeFocusSteal}
        onClick={toggle}
        aria-label="Copy formatting"
        aria-pressed={isActive}
        data-state={isActive}
        data-testid="deleditor-toolbar-format-painter"
        className={BUTTON_CLASS}
      >
        {/* A direct flex child of a fixed-width button needs `shrink-0`, or the default `flex-shrink:1`
        compresses it below its intrinsic size. */}
        <PaintRoller color="currentColor" width={11} height={11} strokeWidth={2.5} className="mly:shrink-0" />
      </button>
    </ToolbarTooltip>
  );
};

export default FormatPainterButton;
