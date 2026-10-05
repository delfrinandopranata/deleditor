import { FC, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { MoveVertical } from 'lucide-react';

import { IMAGE_GAP_ATTRIBUTE } from '@/editor/utils/image-spacing';

import { OPTION_BUTTON_CLASS } from './button-classes';
import { DEFAULT_IMAGE_GAP_OPTIONS_PX, DEFAULT_IMAGE_GAP_PX } from './constants';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarPopover from './toolbar-popover';

interface Props {
  editor: Editor;
  selectionTick: number;
  /**
   * The gaps on offer, in whole pixels. The renderer only honours the values it was configured with, so a host that
   * changes this list changes the renderer's to match.
   */
  gaps?: readonly number[];
  /** What an image with no stored gap renders with; it is shown as the current value until one is chosen. */
  defaultGap?: number;
}

interface GapButtonProps {
  gap: number;
  isApplied: boolean;
  onSelect: (gap: number) => void;
}

const GapButton: FC<GapButtonProps> = ({ gap, isApplied, onSelect }) => {
  const handleClick = useCallback(() => onSelect(gap), [gap, onSelect]);

  return (
    <button
      type="button"
      onMouseDown={preventEditorChromeFocusSteal}
      onClick={handleClick}
      aria-current={isApplied}
      data-testid={`deleditor-toolbar-image-gap-item-${gap}`}
      className={OPTION_BUTTON_CLASS}
    >
      {`${gap}px`}
    </button>
  );
};

/** Gap below the selected image, in whole pixels. Shown only while an image is selected. */
const ImageSpacingControl: FC<Props> = ({
  editor, selectionTick, gaps = DEFAULT_IMAGE_GAP_OPTIONS_PX, defaultGap = DEFAULT_IMAGE_GAP_PX,
}) => {
  const currentGap = useMemo(
    () => (editor.getAttributes('image')[IMAGE_GAP_ATTRIBUTE] as number | null | undefined) ?? defaultGap,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, defaultGap, selectionTick],
  );

  const handleSelect = useCallback((gap: number) => {
    editor.chain().focus().setImageGap(gap).run();
  }, [editor]);

  return (
    <ToolbarPopover
      ariaLabel={`Image spacing, currently ${currentGap} pixels`}
      tooltip={`Space below image (${currentGap}px)`}
      dataTestId="deleditor-toolbar-image-gap"
      trigger={<MoveVertical color="currentColor" width={13} height={13} strokeWidth={2.5} className="mly:shrink-0" />}
    >
      <div className="mly:flex mly:flex-col mly:gap-0.5">
        {gaps.map((gap) => (
          <GapButton key={gap} gap={gap} isApplied={gap === currentGap} onSelect={handleSelect} />
        ))}
      </div>
    </ToolbarPopover>
  );
};

export default ImageSpacingControl;
