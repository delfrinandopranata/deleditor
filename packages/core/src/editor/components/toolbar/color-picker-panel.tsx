import { ChangeEvent, FC, KeyboardEvent, SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';

import { PANEL_LABEL_CLASS } from './button-classes';
import ColorSwatchButton from './color-swatch-button';
import { ColorSwatch } from './constants';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import { addRecentColour, readRecentColours, writeRecentColours } from './recent-colours';

interface Props {
  /** Current colour, or `null` when nothing is applied - `react-colorful` needs a string, so `null` renders as white. */
  color: string | null;
  onColorChange: (color: string) => void;
  /** Optional row above the swatches; text colour has none, highlight keeps its own. */
  presets?: readonly ColorSwatch[];
  /** The always-present swatch row - the host's brand palette, or the neutral defaults. */
  swatches: readonly ColorSwatch[];
  /** Heading of the swatch row. */
  swatchesLabel?: string;
  /** "Text colour" / "Highlight colour" - interpolated into the preset swatch and hex-field labels. */
  controlLabel: string;
  onClear: () => void;
  clearLabel: string;
  dataTestId: string;
  /** Told when the HEX field gains/loses focus, so the host can keep the captured selection visible. */
  onHexFocusChange?: (isFocused: boolean) => void;
}

/** 3 or 6 hex digits, `#` optional. */
const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const HEX_ERROR_MESSAGE = 'Enter a valid HEX code, for example #336699.';

/** `#abc` and `abc` both become `#AABBCC`. */
const normaliseHex = (value: string): string => {
  const digits = value.trim().replace('#', '');
  const full = digits.length === 3 ? digits.split('').map((digit) => digit + digit).join('') : digits;

  return `#${full.toUpperCase()}`;
};

const DEFAULT_DRAFT_COLOR = '#FFFFFF';

/** Case-insensitive hex compare - `react-colorful` emits lowercase, presets are usually uppercase. */
const isSameColor = (first: string | null, second: string | null): boolean =>
  (first?.toLowerCase() ?? null) === (second?.toLowerCase() ?? null);

const DIVIDER = <div className="mly:my-2 mly:h-px mly:bg-gray-200" />;

/**
 * The one colour-picker panel, shared by Text colour and Highlight. Top to bottom: a `HexColorPicker` (gradient
 * square + hue slider) and a hex input, an optional preset row (Highlight's own), the swatch row (6 per row, which
 * sets the 234px width), Recently used, and the clear action last.
 *
 * `onMouseDown={preventEditorChromeFocusSteal}` sits on the swatch/clear buttons only - the hex
 * input is a text field and MUST take real focus to be typable, so the guard is never applied to
 * it (same reasoning the link popover documents for its URL input). Its own `onMouseDown` /
 * `onClick` stop propagation before the popover panel's handlers: the panel's `preventDefault`
 * blocked the field from ever taking focus and its `onClick={close}` dismissed the whole picker the
 * moment the field was clicked, so a HEX code could not be typed at all.
 *
 * DRAFT VS COMMIT (root-caused regression): both `HexColorPicker`'s drag and the HEX field's
 * typing used to call `onColorChange` - which runs `editor.chain().focus()...run()` - on every
 * pointer move / matched keystroke. Tiptap's `focus()` schedules `view.focus()` whenever the view
 * is not already focused, which it never is while the user is dragging the picker or typing in
 * the hex field, so on the very next tick focus jumped back into the document and (for the hex
 * input) subsequent characters were inserted into the email body instead of the field. A drag
 * additionally produced one ProseMirror transaction per pointer-move event - dozens of undo
 * entries per gesture.
 *
 * Fix: `draftColor` is local state, updated on every drag move / hex keystroke with NO editor
 * command run - so the editor is never re-focused while either gesture is in progress, and the
 * race that stole focus mid-keystroke cannot recur. The editor command only runs on:
 * - `HexColorPicker`'s `onChangeEnd` (fires once, on pointer release) - one transaction per drag.
 * - the HEX field's blur (Tab or clicking away) / Enter keydown - the field is not focused at that
 *   point (blur) or about to stop being edited (Enter), so `focus()` re-targeting the editor cannot
 *   interrupt a still-in-progress keystroke.
 * The HEX field is a plain text input (react-colorful's `HexColorInput` never reports an invalid
 * value, so it cannot show an error): `hexText` is the raw text, committed only when it was edited
 * and matches `HEX_PATTERN`; otherwise the inline error shows and the document is left unchanged.
 */
const ColorPickerPanel: FC<Props> = ({
  color,
  onColorChange: applyColor,
  presets = [],
  swatches,
  swatchesLabel = 'Colours',
  controlLabel,
  onClear,
  clearLabel,
  dataTestId,
  onHexFocusChange,
}) => {
  const [recentColours, setRecentColours] = useState(readRecentColours);
  const [draftColor, setDraftColor] = useState(color ?? DEFAULT_DRAFT_COLOR);
  const [hexText, setHexText] = useState(color ?? DEFAULT_DRAFT_COLOR);
  const [isHexDirty, setIsHexDirty] = useState(false);
  const [hexError, setHexError] = useState<string | null>(null);

  useEffect(() => {
    setDraftColor(color ?? DEFAULT_DRAFT_COLOR);
    setHexText(color ?? DEFAULT_DRAFT_COLOR);
    setIsHexDirty(false);
    setHexError(null);
  }, [color]);

  /** Every colour that reaches the document also goes to the top of the "Recently used" row. */
  const onColorChange = useCallback((newColor: string) => {
    const next = addRecentColour(recentColours, newColor);

    setRecentColours(next);
    writeRecentColours(next);
    applyColor(newColor);
  }, [applyColor, recentColours]);

  const handlePickerChange = useCallback((newColor: string) => {
    setDraftColor(newColor);
    setHexText(newColor);
    setHexError(null);
  }, []);

  const handlePickerChangeEnd = useCallback((newColor: string) => {
    setDraftColor(newColor);
    onColorChange(newColor);
  }, [onColorChange]);

  const handleHexChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;

    setHexText(value);
    setIsHexDirty(true);
    setHexError(null);

    if (HEX_PATTERN.test(value.trim())) setDraftColor(normaliseHex(value));
  }, []);

  const commitHex = useCallback(() => {
    if (!isHexDirty) return;

    if (!HEX_PATTERN.test(hexText.trim())) {
      setHexError(HEX_ERROR_MESSAGE);

      return;
    }

    setIsHexDirty(false);
    onColorChange(normaliseHex(hexText));
  }, [hexText, isHexDirty, onColorChange]);

  const stopPropagation = useCallback((event: SyntheticEvent) => {
    event.stopPropagation();
  }, []);

  const handleHexFocus = useCallback(() => onHexFocusChange?.(true), [onHexFocusChange]);

  const handleHexBlur = useCallback(() => {
    onHexFocusChange?.(false);
    commitHex();
  }, [commitHex, onHexFocusChange]);

  const handleHexKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;

    event.preventDefault();
    commitHex();
  }, [commitHex]);

  // 6 swatches per row: 6×28px + 5×8px gap + 24px padding + 2px border.
  return (
    <div className="mly:w-58.5 mly:p-1" data-testid={dataTestId}>
      <HexColorPicker
        color={draftColor}
        onChange={handlePickerChange}
        onChangeEnd={handlePickerChangeEnd}
        className="mly:flex mly:w-full! mly:h-41! mly:flex-col mly:gap-3"
      />
      <input
        type="text"
        value={hexText}
        onChange={handleHexChange}
        onFocus={handleHexFocus}
        onBlur={handleHexBlur}
        onKeyDown={handleHexKeyDown}
        onMouseDown={stopPropagation}
        onClick={stopPropagation}
        aria-label={`${controlLabel} hex value`}
        aria-invalid={hexError !== null}
        data-testid={`${dataTestId}-hex-input`}
        className="mly:mt-2 mly:w-full mly:min-w-0 mly:rounded-lg mly:border mly:border-gray-200 mly:bg-white mly:px-2 mly:py-1.5 mly:text-sm mly:uppercase mly:focus-visible:border-gray-400 mly:focus-visible:outline-hidden"
      />
      {hexError ? (
        <p role="alert" className="mly:mt-1 mly:text-xs mly:text-red-600" data-testid={`${dataTestId}-hex-error`}>
          {hexError}
        </p>
      ) : null}
      {presets.length > 0 && (
        <>
          {DIVIDER}
          <div className="mly:flex mly:flex-wrap mly:gap-2">
            {presets.map((preset) => (
              <ColorSwatchButton
                key={preset.color}
                color={preset.color}
                ariaLabel={`${controlLabel} ${preset.name}`}
                isSelected={isSameColor(preset.color, color)}
                onSelect={onColorChange}
                dataTestId={`${dataTestId}-preset-${preset.name}`}
              />
            ))}
          </div>
        </>
      )}
      {swatches.length > 0 && (
        <>
          {DIVIDER}
          <div className={`mly:mb-1 ${PANEL_LABEL_CLASS}`}>{swatchesLabel}</div>
          <div className="mly:flex mly:flex-wrap mly:gap-2" data-testid={`${dataTestId}-swatches`}>
            {swatches.map((swatch) => (
              <ColorSwatchButton
                key={swatch.color}
                color={swatch.color}
                ariaLabel={swatch.name}
                isSelected={isSameColor(swatch.color, color)}
                onSelect={onColorChange}
                dataTestId={`${dataTestId}-swatch-${swatch.color}`}
              />
            ))}
          </div>
        </>
      )}
      {recentColours.length > 0 && (
        <>
          {DIVIDER}
          <div className={`mly:mb-1 ${PANEL_LABEL_CLASS}`}>Recently used</div>
          <div className="mly:flex mly:flex-wrap mly:gap-2" data-testid={`${dataTestId}-recent`}>
            {recentColours.map((recent) => (
              <ColorSwatchButton
                key={recent}
                color={recent}
                ariaLabel={`${controlLabel} recent ${recent}`}
                isSelected={isSameColor(recent, color)}
                onSelect={onColorChange}
                dataTestId={`${dataTestId}-recent-${recent}`}
              />
            ))}
          </div>
        </>
      )}
      {DIVIDER}
      <button
        type="button"
        onMouseDown={preventEditorChromeFocusSteal}
        onClick={onClear}
        data-testid={`${dataTestId}-clear`}
        className="mly:rounded-sm mly:border-0 mly:bg-transparent mly:px-1 mly:py-0.5 mly:text-left mly:text-xs mly:text-gray-500 mly:hover:text-gray-900"
      >
        {clearLabel}
      </button>
    </div>
  );
};

export default ColorPickerPanel;
