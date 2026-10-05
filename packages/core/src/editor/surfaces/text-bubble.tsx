'use client';

import type { Editor } from '@tiptap/core';
import type { FC } from 'react';
import { createPortal } from 'react-dom';

import { FormattingToolbar, type ToolbarControl } from '@/editor/components/toolbar';

/** The inserts that belong on the fixed toolbar, not on a selection of text. */
const INSERT_CONTROLS: ToolbarControl[] = ['table', 'tableBorder', 'imageSpacing'];

interface Props {
  editor: Editor;
  /** The node `useTextBubbleHost` placed inside the editor's text bubble. */
  host: HTMLElement;
  /** Merged with the inserts the bubble always leaves out. */
  disabledControls?: ToolbarControl[];
}

/**
 * The fixed `FormattingToolbar`'s own formatting controls - the same components and icons - inside the text
 * bubble, so selecting text offers exactly the controls the toolbar does. Panels portal to `document.body` (so
 * the editor never clips them) and are marked as the bubble's own (`BUBBLE_PANEL_ATTRIBUTE`), so focusing the
 * link or hex field does not hide the bubble.
 */
export const TextBubble: FC<Props> = ({ editor, host, disabledControls = [] }) =>
  createPortal(
    <FormattingToolbar
      editor={editor}
      disabledControls={[...INSERT_CONTROLS, ...disabledControls]}
    />,
    host
  );
