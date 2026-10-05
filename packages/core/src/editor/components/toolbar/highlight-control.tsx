import { FC, useCallback, useMemo, useRef } from 'react';
import type { Editor } from '@tiptap/core';
import { Highlighter } from 'lucide-react';

import { setRetainedSelection } from '@/editor/extensions/retained-selection';

import ColorPickerPanel from './color-picker-panel';
import { ColorSwatch, DEFAULT_HIGHLIGHT_PRESETS, DEFAULT_TEXT_SWATCHES } from './constants';
import { clampRange, useMappedRange } from './selection-range';
import ToolbarPopover from './toolbar-popover';

interface Props {
  editor: Editor;
  selectionTick: number;
  /** The preset row above the swatches. */
  presets?: readonly ColorSwatch[];
  /** The swatch row. */
  swatches?: readonly ColorSwatch[];
}

/**
 * Highlight colour: the shared `ColorPickerPanel` (gradient square + hue slider + hex input, then the preset
 * swatches, then clear). Mirrors `TextColorControl` (`core-controls.tsx`) exactly, including the
 * range-capture-into-a-ref pattern the hex input requires: the panel is mounted only while open, so mount = open.
 */
const HighlightControl: FC<Props> = ({
  editor, selectionTick, presets = DEFAULT_HIGHLIGHT_PRESETS, swatches = DEFAULT_TEXT_SWATCHES,
}) => {
  const currentColor = useMemo(
    () => (editor.isActive('highlight') ? (editor.getAttributes('highlight').color as string | undefined) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const triggerBarStyle = useMemo(() => ({ backgroundColor: currentColor ?? 'transparent' }), [currentColor]);

  return (
    <ToolbarPopover
      ariaLabel="Highlight colour"
      tooltip="Highlight colour"
      dataTestId="deleditor-toolbar-highlight"
      trigger={(
        <span aria-hidden className="mly:flex mly:flex-col mly:items-center mly:gap-0.5">
          <Highlighter color="currentColor" width={12} height={12} strokeWidth={2.5} />
          <span className="mly:h-0.5 mly:w-3 mly:rounded-full" style={triggerBarStyle} />
        </span>
      )}
    >
      {() => <HighlightPanel editor={editor} currentColor={currentColor} presets={presets} swatches={swatches} />}
    </ToolbarPopover>
  );
};

interface PanelProps {
  editor: Editor;
  currentColor: string | null;
  presets: readonly ColorSwatch[];
  swatches: readonly ColorSwatch[];
}

const HighlightPanel: FC<PanelProps> = ({ editor, currentColor, presets, swatches }) => {
  const rangeRef = useRef({ from: editor.state.selection.from, to: editor.state.selection.to });

  useMappedRange(editor, rangeRef);

  // Clamped against the CURRENT doc as a second line of defence - a mapped range can still describe content
  // ProseMirror rejects (e.g. spanning a deleted node), and a click handler must never throw a `RangeError`.
  const applyHighlight = useCallback((color: string) => {
    try {
      editor.chain().focus().setTextSelection(clampRange(editor, rangeRef.current)).setHighlight({ color }).run();
    } catch {
      // Range no longer valid against the current document - nothing to apply.
    }
  }, [editor]);

  const handleHexFocusChange = useCallback((isFocused: boolean) => {
    setRetainedSelection(editor, isFocused ? clampRange(editor, rangeRef.current) : null);
  }, [editor]);

  const clearHighlight = useCallback(() => {
    try {
      editor.chain().focus().setTextSelection(clampRange(editor, rangeRef.current)).unsetHighlight().run();
    } catch {
      // Range no longer valid against the current document - nothing to clear.
    }
  }, [editor]);

  return (
    <ColorPickerPanel
      color={currentColor}
      onColorChange={applyHighlight}
      presets={presets}
      swatches={swatches}
      controlLabel="Highlight"
      onClear={clearHighlight}
      clearLabel="No highlight"
      dataTestId="deleditor-toolbar-highlight-panel"
      onHexFocusChange={handleHexFocusChange}
    />
  );
};

export default HighlightControl;
