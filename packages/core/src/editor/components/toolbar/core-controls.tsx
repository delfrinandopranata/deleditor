import {
  ChangeEvent, FC, FormEvent, KeyboardEvent, SyntheticEvent, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import type { Editor } from '@tiptap/core';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  ColumnsIcon,
  CornerDownLeft,
  EraserIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Italic,
  Link,
  List,
  ListOrdered,
  PilcrowIcon,
  Strikethrough,
  Underline,
} from 'lucide-react';

import { LtrIcon, RtlIcon } from '@/editor/components/icons/text-direction-icon';
import { setRetainedSelection } from '@/editor/extensions/retained-selection';
import { DEFAULT_PLACEHOLDER_URL, useDeleditorContext } from '@/editor/provider';
import { hasRefusedScheme } from '@/editor/utils/links';

import { BUTTON_CLASS, BUTTON_GLYPH_CLASS } from './button-classes';
import ColorPickerPanel from './color-picker-panel';
import {
  BlockTypeOption,
  ColorSwatch,
  DEFAULT_TEXT_SWATCHES,
  TextAlignOption,
  TextDirectionOption,
} from './constants';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import { clampRange, useMappedRange } from './selection-range';
import ToolbarMenu, { type ToolbarMenuItem } from './toolbar-menu';
import ToolbarPopover from './toolbar-popover';
import ToolbarTooltip from './toolbar-tooltip';

interface Props {
  editor: Editor;
  selectionTick: number;
}

type IconComponent = FC<{ color?: string; width?: number; height?: number; strokeWidth?: number; className?: string }>;

/**
 * Every glyph here is lucide-react's, the same set the text bubble uses, so the bar and the bubble read as one
 * system. `iconSize` is tuned per icon: each glyph's own ink fill varies by artwork even at identical nominal size
 * and stroke, so every value is `round(228 / largest-ink-dimension)` against lucide's 24-unit viewBox.
 */
const ToolbarControlButton: FC<{
  ariaLabel: string;
  tooltip: string;
  isActive: boolean;
  isDisabled?: boolean;
  onClick: () => void;
  dataTestId: string;
  icon?: IconComponent;
  glyph?: string;
  /**
   * Nominal render size in px, default 12. The button is a fixed-width flex container, so the icon - as its direct
   * flex child - MUST carry `shrink-0` or the default `flex-shrink:1` compresses it below its intrinsic size;
   * controls that route through a wrapping `<span>` (`ToolbarPopover`) are insulated from this.
   */
  iconSize?: number;
}> = ({ ariaLabel, tooltip, isActive, isDisabled, onClick, dataTestId, icon: Icon, glyph, iconSize = 12 }) => (
  <ToolbarTooltip content={tooltip}>
    <button
      type="button"
      onMouseDown={preventEditorChromeFocusSteal}
      onClick={onClick}
      disabled={isDisabled}
      aria-label={ariaLabel}
      aria-pressed={isActive}
      data-state={isActive}
      data-testid={dataTestId}
      className={BUTTON_CLASS}
    >
      {Icon
        ? <Icon color="currentColor" width={iconSize} height={iconSize} strokeWidth={2.5} className="mly:shrink-0" />
        : <span aria-hidden className={BUTTON_GLYPH_CLASS}>{glyph}</span>}
    </button>
  </ToolbarTooltip>
);

export type MarkName = 'bold' | 'italic' | 'underline' | 'strike';

const MARKS: Record<MarkName, { label: string; icon: IconComponent; toggle: (editor: Editor) => void }> = {
  bold: { label: 'Bold', icon: Bold, toggle: (editor) => editor.chain().focus().toggleBold().run() },
  italic: { label: 'Italic', icon: Italic, toggle: (editor) => editor.chain().focus().toggleItalic().run() },
  underline: { label: 'Underline', icon: Underline, toggle: (editor) => editor.chain().focus().toggleUnderline().run() },
  strike: { label: 'Strikethrough', icon: Strikethrough, toggle: (editor) => editor.chain().focus().toggleStrike().run() },
};

/** Bold / italic / underline / strike - bare buttons (binary toggles). */
export const MarkButton: FC<Props & { mark: MarkName }> = ({ editor, selectionTick, mark }) => {
  const isActive = useMemo(
    () => editor.isActive(mark),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, mark, selectionTick],
  );

  const { label, icon, toggle } = MARKS[mark];
  const handleClick = useCallback(() => toggle(editor), [editor, toggle]);

  return (
    <ToolbarControlButton
      ariaLabel={label}
      tooltip={label}
      isActive={isActive}
      onClick={handleClick}
      dataTestId={`deleditor-toolbar-${mark}`}
      icon={icon}
      iconSize={14}
    />
  );
};

/** Clear formatting - its own control, placed after the lists and before the colour controls. */
export const ClearFormattingButton: FC<{ editor: Editor }> = ({ editor }) => {
  const clearFormatting = useCallback(
    () => editor.chain().focus().unsetAllMarks().clearNodes().run(),
    [editor],
  );

  return (
    <ToolbarControlButton
      ariaLabel="Clear formatting"
      tooltip="Clear formatting"
      isActive={false}
      onClick={clearFormatting}
      dataTestId="deleditor-toolbar-clear-formatting"
      icon={EraserIcon}
      iconSize={11}
    />
  );
};

interface IconStripItem<TId extends string = string> {
  id: TId;
  title: string;
  icon: IconComponent;
  isApplied: boolean;
}

/**
 * A compact horizontal strip of icon-only buttons in a small floating panel - the text bubble's own popovers render
 * their alignment items as one row of buttons rather than a labelled vertical list. Reused by `AlignMenu` and
 * `TextDirectionButton`, both real choice-sets.
 *
 * Keyboard: Left/Right (and Up/Down) arrows move focus between buttons, roving-tabindex style; Enter/Space
 * activates the focused button (native `<button>` behaviour); Escape and focus-return-to-trigger belong to
 * `ToolbarPopover`. Clicking any button closes the panel via its click-to-close, the same click-to-select-then-close
 * pattern every other option list in this toolbar uses.
 *
 * `ToolbarPopover`'s own trigger keeps DOM focus on the editor when it opens (its `onMouseDown` guard prevents the
 * browser's default focus-shift, so the live text selection survives) - which means nothing here has real DOM focus
 * yet either, and an arrow key pressed before the user explicitly tabs in reaches the still-focused
 * `contenteditable` and moves the real caret instead of this strip's roving selection. So focus moves onto the
 * applicable button as soon as the strip mounts (mount = the popover just opened) - ProseMirror's
 * `state.selection` does not depend on DOM focus to stay valid, so this costs nothing to the command that follows.
 */
const IconStrip = <TId extends string>({
  items, onSelect, dataTestId,
}: { items: IconStripItem<TId>[]; onSelect: (id: TId) => void; dataTestId: string }): ReturnType<FC> => {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const appliedIndex = items.findIndex((item) => item.isApplied);

    buttonRefs.current[appliedIndex >= 0 ? appliedIndex : 0]?.focus();
    // Runs once, on mount only - re-focusing on every `items` update would steal focus back from
    // a button the user has since moved to via the roving-tabindex arrows below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const isNext = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const isPrev = event.key === 'ArrowLeft' || event.key === 'ArrowUp';

    if (!isNext && !isPrev) return;

    event.preventDefault();
    const nextIndex = isNext ? (index + 1) % items.length : (index - 1 + items.length) % items.length;

    buttonRefs.current[nextIndex]?.focus();
  }, [items.length]);

  return (
    <div role="radiogroup" className="mly:flex mly:items-center mly:gap-1" data-testid={dataTestId}>
      {items.map((item, index) => {
        const Icon = item.icon;
        const handleClick = () => onSelect(item.id);
        const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => handleKeyDown(event, index);
        const setRef = (el: HTMLButtonElement | null) => { buttonRefs.current[index] = el; };

        return (
          <ToolbarTooltip content={item.title} key={item.id}>
            <button
              ref={setRef}
              type="button"
              role="radio"
              aria-checked={item.isApplied}
              aria-label={item.title}
              data-state={item.isApplied}
              data-testid={`${dataTestId}-${item.id}`}
              onMouseDown={preventEditorChromeFocusSteal}
              onClick={handleClick}
              onKeyDown={handleKey}
              className={BUTTON_CLASS}
            >
              <Icon color="currentColor" width={17} height={17} strokeWidth={2.5} className="mly:shrink-0" />
            </button>
          </ToolbarTooltip>
        );
      })}
    </div>
  );
};

/**
 * Alignment - a real choice-set (current value, not a one-shot transform), so it collapses into one trigger whose
 * glyph reflects the current alignment; the panel is the compact `IconStrip` (left/centre/right/justify).
 */
export const AlignMenu: FC<Props> = ({ editor, selectionTick }) => {
  const isActive = useMemo(
    () => ({
      left: editor.isActive({ textAlign: 'left' }),
      center: editor.isActive({ textAlign: 'center' }),
      right: editor.isActive({ textAlign: 'right' }),
      justify: editor.isActive({ textAlign: 'justify' }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const items = useMemo<IconStripItem<TextAlignOption>[]>(() => [
    { id: 'left', title: 'Align left', icon: AlignLeft, isApplied: isActive.left },
    { id: 'center', title: 'Align centre', icon: AlignCenter, isApplied: isActive.center },
    { id: 'right', title: 'Align right', icon: AlignRight, isApplied: isActive.right },
    { id: 'justify', title: 'Justify', icon: AlignJustify, isApplied: isActive.justify },
  ], [isActive]);

  const activeItem = useMemo(() => items.find((item) => item.isApplied) ?? items[0], [items]);
  const TriggerIcon = activeItem.icon;

  const handleSelect = useCallback((id: TextAlignOption) => {
    editor.chain().focus().setTextAlign(id).run();
  }, [editor]);

  return (
    <ToolbarPopover
      ariaLabel={`Alignment, currently ${activeItem.title}`}
      tooltip="Alignment"
      dataTestId="deleditor-toolbar-align"
      trigger={<TriggerIcon color="currentColor" width={13} height={13} strokeWidth={2.5} />}
    >
      <IconStrip items={items} onSelect={handleSelect} dataTestId="deleditor-toolbar-align-strip" />
    </ToolbarPopover>
  );
};

const FOOTER_NODE = 'footer';

/** The block whose `textDirection` the selection reads and writes: a heading, a footer, or a paragraph. */
const directionBlockOf = (editor: Editor): string => {
  if (editor.isActive('heading')) return 'heading';

  return editor.isActive(FOOTER_NODE) ? FOOTER_NODE : 'paragraph';
};

/**
 * Text direction - a trigger opening a two-button `IconStrip` (LTR / RTL), matching the text bubble's own direction
 * switch. `setTextDirection` writes paragraphs only, so a heading takes the attribute directly and a footer has its
 * own command.
 */
export const TextDirectionButton: FC<Props> = ({ editor, selectionTick }) => {
  const direction = useMemo<TextDirectionOption>(() => {
    const blockAttrs = editor.getAttributes(directionBlockOf(editor));

    return (blockAttrs.textDirection as string | undefined) === 'rtl' ? 'rtl' : 'ltr';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, selectionTick]);

  const items = useMemo<IconStripItem<TextDirectionOption>[]>(() => [
    { id: 'ltr', title: 'Left to right', icon: LtrIcon, isApplied: direction === 'ltr' },
    { id: 'rtl', title: 'Right to left', icon: RtlIcon, isApplied: direction === 'rtl' },
  ], [direction]);

  const DirectionIcon = direction === 'rtl' ? RtlIcon : LtrIcon;

  const handleSelect = useCallback((id: TextDirectionOption) => {
    const block = directionBlockOf(editor);

    if (block === FOOTER_NODE) {
      editor.chain().focus().setFooterTextDirection(id).run();

      return;
    }

    editor.chain().focus().updateAttributes(block, { textDirection: id }).run();
  }, [editor]);

  return (
    <ToolbarPopover
      ariaLabel={`Text direction, currently ${direction === 'rtl' ? 'right to left' : 'left to right'}`}
      tooltip="Text direction"
      dataTestId="deleditor-toolbar-direction"
      trigger={<DirectionIcon color="currentColor" width={13} height={13} strokeWidth={2.5} />}
    >
      <IconStrip items={items} onSelect={handleSelect} dataTestId="deleditor-toolbar-direction-strip" />
    </ToolbarPopover>
  );
};

/** Bullet / numbered lists - bare buttons (binary toggles, only two options). */
export const ListButtons: FC<Props> = ({ editor, selectionTick }) => {
  const isActive = useMemo(
    () => ({
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const toggleBulletList = useCallback(() => editor.chain().focus().toggleBulletList().run(), [editor]);
  const toggleOrderedList = useCallback(() => editor.chain().focus().toggleOrderedList().run(), [editor]);

  return (
    <>
      <ToolbarControlButton ariaLabel="Bullet list" tooltip="Bullet list" isActive={isActive.bulletList} onClick={toggleBulletList} dataTestId="deleditor-toolbar-list-bullet" icon={List} iconSize={13} />
      <ToolbarControlButton ariaLabel="Numbered list" tooltip="Numbered list" isActive={isActive.orderedList} onClick={toggleOrderedList} dataTestId="deleditor-toolbar-list-ordered" icon={ListOrdered} iconSize={13} />
    </>
  );
};

const BLOCK_TYPE_DESCRIPTION: Record<BlockTypeOption, string> = {
  paragraph: 'Plain body text',
  h1: 'Large section heading',
  h2: 'Medium section heading',
  h3: 'Small section heading',
};

/**
 * Block type (Paragraph/H1/H2/H3) - a real choice-set, so it collapses into one menu trigger whose glyph reflects
 * the current block: `PilcrowIcon` at rest, swapping to `Heading1Icon`/`Heading2Icon`/`Heading3Icon` when a heading
 * is active. Full menu anatomy - header, descriptions, footer.
 */
export const BlockTypeMenu: FC<Props> = ({ editor, selectionTick }) => {
  const isActive = useMemo(
    () => ({
      paragraph: editor.isActive('paragraph') && !editor.isActive('bulletList') && !editor.isActive('orderedList'),
      h1: editor.isActive('heading', { level: 1 }),
      h2: editor.isActive('heading', { level: 2 }),
      h3: editor.isActive('heading', { level: 3 }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const items = useMemo<ToolbarMenuItem<BlockTypeOption>[]>(() => [
    { id: 'paragraph', title: 'Paragraph', description: BLOCK_TYPE_DESCRIPTION.paragraph, icon: PilcrowIcon, isApplied: isActive.paragraph },
    { id: 'h1', title: 'Heading 1', description: BLOCK_TYPE_DESCRIPTION.h1, icon: Heading1Icon, isApplied: isActive.h1 },
    { id: 'h2', title: 'Heading 2', description: BLOCK_TYPE_DESCRIPTION.h2, icon: Heading2Icon, isApplied: isActive.h2 },
    { id: 'h3', title: 'Heading 3', description: BLOCK_TYPE_DESCRIPTION.h3, icon: Heading3Icon, isApplied: isActive.h3 },
  ], [isActive]);

  const activeItem = useMemo(() => items.find((item) => item.isApplied) ?? items[0], [items]);
  const TriggerIcon = activeItem.icon ?? PilcrowIcon;

  const handleSelect = useCallback((id: BlockTypeOption) => {
    switch (id) {
      case 'h1':
        editor.chain().focus().liftListItem('listItem').setHeading({ level: 1 }).run();
        break;
      case 'h2':
        editor.chain().focus().liftListItem('listItem').setHeading({ level: 2 }).run();
        break;
      case 'h3':
        editor.chain().focus().liftListItem('listItem').setHeading({ level: 3 }).run();
        break;
      default:
        editor.chain().focus().liftListItem('listItem').setParagraph().run();
    }
  }, [editor]);

  return (
    <ToolbarMenu
      ariaLabel={`Block type, currently ${activeItem.title}`}
      tooltip="Block type"
      dataTestId="deleditor-toolbar-block-type"
      items={items}
      onSelect={handleSelect}
      header="TEXT STYLE"
      showFooter
      trigger={TriggerIcon && <TriggerIcon color="currentColor" width={14} height={14} strokeWidth={2.5} />}
    />
  );
};

/**
 * The Link button's popover panel: a plain URL input.
 *
 * - The placeholder is the provider's `placeholderUrl`, the same hint every other link field shows.
 * - No URL normalisation of any kind - the raw input goes straight into `setLink({ href })`. It never prepends a
 *   scheme; the host adds one on save.
 * - Enter submits the form (native browser behaviour) and applies the link; Escape is handled by `ToolbarPopover`.
 * - An empty submitted value calls `unsetLink` rather than setting an empty `href`.
 * - Setting/clearing a link also sets/unsets the underline mark, matching the text bubble's own link handler
 *   exactly (`setLink(...).setUnderline()` / `unsetLink().unsetUnderline()`) - see the comment on `handleSubmit`
 *   for why.
 *
 * SELECTION CAPTURE: the trigger button keeps the mouse-focus guard, so opening the popover never touches the
 * editor's selection. But the `<input>` below must take real DOM focus to be typable at all - the guard cannot be
 * applied to it - so by the time the user has clicked in and typed, the editor's live `state.selection` is no
 * longer trustworthy. The range is captured exactly once, into a ref, at the instant this component mounts
 * (`ToolbarPopover` only renders its panel content while open, so mount = open), and `handleSubmit` re-targets that
 * captured range explicitly with `setTextSelection` before `extendMarkRange`/`setLink`/`unsetLink` - it never reads
 * `editor.state.selection` directly.
 *
 * The input's own `onMouseDown`/`onClick` stop propagation before reaching `ToolbarPopover`'s panel-level
 * handlers: the guard would otherwise block the browser's native caret placement inside the input, and the
 * click-to-close would dismiss the popover the instant the user clicked into the field.
 */
const LinkPopoverContent: FC<{ editor: Editor; close: () => void }> = ({ editor, close }) => {
  const { placeholderUrl = DEFAULT_PLACEHOLDER_URL } = useDeleditorContext();
  // Read on every render but only ever kept from the first: `useRef`'s initial-value argument isn't lazy, but the
  // read is a plain, side-effect-free access of `editor.state.selection`.
  const rangeRef = useRef({ from: editor.state.selection.from, to: editor.state.selection.to });
  useMappedRange(editor, rangeRef);
  const [url, setUrl] = useState(() => (editor.isActive('link') ? (editor.getAttributes('link').href as string) ?? '' : ''));

  const focusOnMount = useCallback((el: HTMLInputElement | null) => {
    el?.focus();
  }, []);

  const stopPropagation = useCallback((event: SyntheticEvent) => {
    event.stopPropagation();
  }, []);

  const handleChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setUrl(event.target.value);
  }, []);

  const handleSubmit = useCallback((event: FormEvent) => {
    event.preventDefault();

    // A refused scheme (`javascript:` ...) creates no link and no underline; `setLink` would refuse it, but the
    // `setUnderline` chained after it would not.
    if (hasRefusedScheme(url)) {
      close();

      return;
    }

    // Bail out safely rather than throwing a `RangeError` out of a form-submit handler if the mapped range still
    // describes content ProseMirror rejects.
    try {
      const trimmedUrl = url.trim();
      const chain = editor.chain().focus().setTextSelection(clampRange(editor, rangeRef.current)).extendMarkRange('link');

      // The text bubble's own link input toggles underline alongside the link itself. Its bubble stays mounted
      // alongside this toolbar, so this control must apply the same side-effect - otherwise the two live link
      // controls would leave different formatting for the same action.
      if (trimmedUrl) {
        chain.setLink({ href: trimmedUrl }).setUnderline().run();
      } else {
        chain.unsetLink().unsetUnderline().run();
      }
    } catch {
      // Range no longer valid against the current document - nothing to apply.
    }

    close();
  }, [close, editor, url]);

  return (
    <form onSubmit={handleSubmit}>
      <div className="mly:relative mly:flex mly:items-center">
        <Link color="currentColor" width={12} height={12} strokeWidth={2.5} className="mly:pointer-events-none mly:absolute mly:left-2 mly:text-gray-400" />
        <input
          ref={focusOnMount}
          type="text"
          value={url}
          onChange={handleChange}
          onMouseDown={stopPropagation}
          onClick={stopPropagation}
          placeholder={placeholderUrl}
          aria-label="Link URL"
          data-testid="deleditor-toolbar-link-input"
          className="mly:h-8 mly:w-56 mly:rounded-lg mly:border mly:border-gray-300 mly:bg-white mly:pr-7 mly:pl-7 mly:text-sm mly:text-gray-900 mly:outline-hidden mly:placeholder:text-gray-400 mly:focus:border-gray-500"
        />
        <button
          type="submit"
          aria-label="Apply link"
          onMouseDown={preventEditorChromeFocusSteal}
          data-testid="deleditor-toolbar-link-apply"
          className="mly:absolute mly:right-1.5 mly:border-0 mly:bg-transparent mly:p-0 mly:text-gray-400 mly:hover:text-gray-900"
        >
          <CornerDownLeft width={12} height={12} strokeWidth={2.5} color="currentColor" />
        </button>
      </div>
    </form>
  );
};

/**
 * The Link button and its popover panel. `isLinkActive` drives the same pressed look `data-state=true` gives every
 * other control; `ToolbarPopover`'s own trigger takes `data-state` from Radix (open/closed), so the equivalent
 * classes are passed directly.
 */
export const LinkControl: FC<Props> = ({ editor, selectionTick }) => {
  const isLinkActive = useMemo(
    () => editor.isActive('link'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  return (
    <ToolbarPopover
      ariaLabel="Insert link"
      tooltip="Insert link"
      dataTestId="deleditor-toolbar-link"
      className={isLinkActive ? 'mly:bg-white mly:shadow-xs' : undefined}
      trigger={<Link color="currentColor" width={11} height={11} strokeWidth={2.5} className="mly:shrink-0" />}
    >
      {(close) => <LinkPopoverContent editor={editor} close={close} />}
    </ToolbarPopover>
  );
};

/** Inserts a columns block - the same command the slash-command Columns block runs, minus the slash-typed range. */
export const InsertColumnsButton: FC<{ editor: Editor }> = ({ editor }) => {
  const insertColumns = useCallback(() => editor.chain().focus().setColumns().run(), [editor]);

  return (
    <ToolbarControlButton
      ariaLabel="Insert columns"
      tooltip="Insert columns"
      isActive={false}
      onClick={insertColumns}
      dataTestId="deleditor-toolbar-columns"
      icon={ColumnsIcon}
      iconSize={13}
    />
  );
};

interface TextColorControlProps extends Props {
  /** The swatch row in the picker. Defaults to a neutral palette; a host with a brand palette passes its own. */
  swatches?: readonly ColorSwatch[];
  swatchesLabel?: string;
}

/**
 * Text colour - the shared `ColorPickerPanel` (gradient square + hue slider + hex input, then swatches, Recently
 * used and clear). The trigger is a plain icon button with the current colour as a bar under it.
 *
 * SELECTION CAPTURE: the hex input inside `ColorPickerPanel` must take real DOM focus to be typable, so by the time
 * the user has clicked in and typed, `editor.state.selection` is no longer trustworthy - same problem
 * `LinkPopoverContent` (above) already solves. The range is captured once into a ref at mount (`ToolbarPopover` only
 * renders panel content while open, so mount = open) and every command targets that captured range explicitly via
 * `setTextSelection`, never the live selection.
 */
export const TextColorControl: FC<TextColorControlProps> = ({
  editor, selectionTick, swatches = DEFAULT_TEXT_SWATCHES, swatchesLabel,
}) => {
  const currentColor = useMemo(
    () => (editor.getAttributes('textStyle').color as string | undefined) ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const triggerBarStyle = useMemo(() => ({ backgroundColor: currentColor ?? 'transparent' }), [currentColor]);

  return (
    <ToolbarPopover
      ariaLabel={`Text colour${currentColor ? `, currently ${currentColor}` : ''}`}
      tooltip="Text colour"
      dataTestId="deleditor-toolbar-colour"
      trigger={(
        <span aria-hidden className="mly:flex mly:flex-col mly:items-center mly:gap-0.5">
          <Baseline color="currentColor" width={14} height={14} strokeWidth={2.5} />
          <span className="mly:h-0.5 mly:w-3 mly:rounded-full" style={triggerBarStyle} />
        </span>
      )}
    >
      {() => <TextColorPanel editor={editor} currentColor={currentColor} swatches={swatches} swatchesLabel={swatchesLabel} />}
    </ToolbarPopover>
  );
};

const TextColorPanel: FC<{
  editor: Editor;
  currentColor: string | null;
  swatches: readonly ColorSwatch[];
  swatchesLabel?: string;
}> = ({ editor, currentColor, swatches, swatchesLabel }) => {
  const rangeRef = useRef({ from: editor.state.selection.from, to: editor.state.selection.to });
  useMappedRange(editor, rangeRef);

  const applyColor = useCallback((color: string) => {
    try {
      editor.chain().focus().setTextSelection(clampRange(editor, rangeRef.current)).setColor(color).run();
    } catch {
      // Range no longer valid against the current document - nothing to apply.
    }
  }, [editor]);

  const handleHexFocusChange = useCallback((isFocused: boolean) => {
    setRetainedSelection(editor, isFocused ? clampRange(editor, rangeRef.current) : null);
  }, [editor]);

  const clearColor = useCallback(() => {
    try {
      editor.chain().focus().setTextSelection(clampRange(editor, rangeRef.current)).unsetColor().run();
    } catch {
      // Range no longer valid against the current document - nothing to clear.
    }
  }, [editor]);

  return (
    <ColorPickerPanel
      color={currentColor}
      onColorChange={applyColor}
      swatches={swatches}
      swatchesLabel={swatchesLabel}
      controlLabel="Text colour"
      onClear={clearColor}
      clearLabel="Clear text colour"
      dataTestId="deleditor-toolbar-colour-panel"
      onHexFocusChange={handleHexFocusChange}
    />
  );
};
