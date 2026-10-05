import { FC, MouseEvent, ReactNode, useCallback, useRef, useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';

import { cn } from '@/editor/utils/classname';

import { BUBBLE_PANEL_ATTRIBUTE, findBubble, holdBubbleOpen } from './bubble-panel';
import { BUTTON_CLASS } from './button-classes';
import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarTooltip from './toolbar-tooltip';

interface Props {
  /** Content of the trigger button - a size label, a swatch preview, etc. */
  trigger: ReactNode;
  /**
   * Popover panel content, rendered only while open. A plain `ReactNode` relies on the panel's own click-to-close
   * (a click anywhere inside closes it - the click-to-select-then-close pattern every option list here uses). A
   * panel that needs to close itself for a reason that never fires a click on the panel - e.g. the link popover
   * closing on Enter-submit inside its `<input>`, where the browser's native form-submit never dispatches a
   * bubbling click - can instead pass a function and call the `close` it is handed.
   */
  children: ReactNode | ((close: () => void) => ReactNode);
  ariaLabel: string;
  /**
   * Static tooltip copy - independent of `ariaLabel`, which may carry a dynamic current value
   * (`Font size, currently 24 pixels`) the tooltip copy does not repeat.
   */
  tooltip: string;
  dataTestId?: string;
  className?: string;
  isDisabled?: boolean;
  /** Overrides the trigger's base chrome class - used by the font size, whose face is text and so needs auto width. */
  triggerBaseClassName?: string;
  /** Classes for the panel, merged over its padded, bordered default. */
  panelClassName?: string;
  /** Extra attributes for the trigger, e.g. `aria-haspopup="menu"`. */
  triggerAttributes?: Record<string, string>;
  /** Extra attributes for the panel, e.g. `role="menu"`. */
  panelAttributes?: Record<string, string | number>;
  /** Focus the trigger whenever the panel closes, not only on Escape. Menus use it; panels that apply to the editor do not. */
  shouldRestoreFocus?: boolean;
}

/** Gap kept between the panel and the viewport edge when flipping, shifting and capping its height. */
const VIEWPORT_PADDING = 8;

/** A panel holding this attribute stays open after a click inside it (a control that applies several options in a row). */
export const KEEP_POPOVER_OPEN_ATTRIBUTE = 'data-keep-popover-open';

const PANEL_CLASS = 'mly-editor mly:z-9999 mly:overflow-y-auto mly:rounded-lg mly:border mly:border-gray-200 mly:bg-white mly:p-2 mly:shadow-md mly:outline-hidden';

/**
 * A small trigger + panel dropdown for the formatting toolbar - lighter than a searchable select, which this
 * toolbar's fixed, short option sets (font sizes, line spacing, swatches) don't need. A Radix popover portalled to
 * `document.body`: the text bubble is portalled there too (tippy), and a panel nested inside the editor's own DOM
 * can never out-stack a body-level portal by raising its `z-index` alone, because that z-index only competes
 * within the editor's own stacking context. Radix measures the panel against the visible viewport, so
 * `--radix-popover-content-available-height` caps it to the room really on screen and it scrolls inside.
 *
 * MOUSE-FOCUS GUARD: the browser's default action on `mousedown` moves DOM focus - and with it the live text
 * selection - onto whatever was clicked. A plain `<button>` over a `contenteditable` editor is exactly the case
 * that breaks: opening the popover collapses the editor's selection, and choosing an option collapses it a second
 * time, so by the time `setFontSize`/`setHighlight`/`setColor` runs, there is nothing selected to apply it to - the
 * command "succeeds" against an empty range and the document never changes. `event.preventDefault()` on
 * `mousedown` (not `click`) stops the browser doing this at all, for both the trigger AND every option inside the
 * panel (one guard on the panel container, since `mousedown` bubbles). It has no effect on keyboard activation
 * (Enter/Space go through `keydown`/`keyup`), so Tab-to-reach and Enter/Space-to-activate are untouched. Fixed once
 * here rather than per call site because every popover control renders through this component.
 *
 * FOCUS: Radix would move focus into the panel on open and back to the trigger on close, and would dismiss the
 * panel when focus lands outside it. The first two would take focus from the editor (hiding a bubble the control
 * lives in) and the last would close a panel the moment a command re-focuses the editor, so all three are turned
 * off; a pointer press outside and Escape still dismiss.
 */
const ToolbarPopover: FC<Props> = ({
  trigger,
  children,
  ariaLabel,
  tooltip,
  dataTestId,
  className,
  isDisabled,
  triggerBaseClassName,
  panelClassName,
  triggerAttributes,
  panelAttributes,
  shouldRestoreFocus = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const isEscapedRef = useRef(false);

  const close = useCallback(() => setIsOpen(false), []);

  /**
   * Click-to-select-then-close, except inside a `<form>` or a `KEEP_POPOVER_OPEN_ATTRIBUTE` region: a submit
   * button's click bubbles here before the browser runs the submit, the panel unmounts, and the form never submits
   * (Enter in its field synthesises that same click). A form closes itself via the `close` it is handed.
   */
  const handlePanelClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest(`form, [${KEEP_POPOVER_OPEN_ATTRIBUTE}]`)) return;

    close();
  }, [close]);

  /** The Escape is used up here: left to bubble, a drawer or modal holding the editor closes on its own listener. */
  const handleEscape = useCallback((event: KeyboardEvent) => {
    event.stopPropagation();
    isEscapedRef.current = true;
  }, []);

  const handleOpenAutoFocus = useCallback((event: Event) => event.preventDefault(), []);

  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();

    if (shouldRestoreFocus || isEscapedRef.current) triggerRef.current?.focus();

    isEscapedRef.current = false;
  }, [shouldRestoreFocus]);

  const preventDismiss = useCallback((event: Event) => event.preventDefault(), []);

  const bubble = isOpen ? findBubble(triggerRef.current) : null;

  const handlePanelMouseDownCapture = useCallback(
    (event: MouseEvent<HTMLDivElement>) => holdBubbleOpen(bubble, event.target),
    [bubble],
  );

  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
      <ToolbarTooltip content={tooltip}>
        <PopoverPrimitive.Trigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label={ariaLabel}
            disabled={isDisabled}
            onMouseDown={preventEditorChromeFocusSteal}
            data-testid={dataTestId}
            className={cn(triggerBaseClassName ?? BUTTON_CLASS, className)}
            {...triggerAttributes}
          >
            {/* A bare icon would be the button's sole flex child, and the default `flex-shrink:1` compresses it
            below its intrinsic size. Wrapping it here covers every current and future trigger at the root. */}
            <span className="mly:flex mly:shrink-0 mly:items-center mly:justify-center">{trigger}</span>
          </button>
        </PopoverPrimitive.Trigger>
      </ToolbarTooltip>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={VIEWPORT_PADDING}
          style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}
          className={cn(PANEL_CLASS, panelClassName)}
          {...(bubble ? { [BUBBLE_PANEL_ATTRIBUTE]: '' } : {})}
          {...panelAttributes}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
          onEscapeKeyDown={handleEscape}
          onFocusOutside={preventDismiss}
          onMouseDownCapture={handlePanelMouseDownCapture}
          onMouseDown={preventEditorChromeFocusSteal}
          onClick={handlePanelClick}
        >
          {typeof children === 'function' ? children(close) : children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};

export default ToolbarPopover;
