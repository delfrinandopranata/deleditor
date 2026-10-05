import { FC, KeyboardEvent, ReactNode, useCallback, useState } from 'react';

import { cn } from '@/editor/utils/classname';

import { preventEditorChromeFocusSteal } from './prevent-focus-steal';
import ToolbarPopover from './toolbar-popover';

export interface ToolbarMenuItem<TId extends string = string> {
  id: TId;
  title: string;
  description?: string;
  icon?: FC<{ color?: string; width?: number; height?: number; strokeWidth?: number }>;
  isApplied: boolean;
  /** Accessible name for the row, when the visible `title` is deliberately styled (e.g. odd-cased). */
  ariaLabel?: string;
}

interface Props<TId extends string> {
  /** Trigger content - a single icon, no chevron (clicking the icon opens the panel). */
  trigger: ReactNode;
  ariaLabel: string;
  tooltip: string;
  dataTestId: string;
  items: ToolbarMenuItem<TId>[];
  onSelect: (id: TId) => void;
  /** Section header copy, e.g. "TEXT STYLE" - block-type menu only. */
  header?: string;
  /** Keyboard-navigation footer - block-type menu only. */
  showFooter?: boolean;
  className?: string;
  isDisabled?: boolean;
}

interface ListProps<TId extends string> {
  items: ToolbarMenuItem<TId>[];
  onSelect: (id: TId) => void;
  close: () => void;
  dataTestId: string;
  header?: string;
  showFooter?: boolean;
}

/**
 * The menu panel's content. Mounted only while the popover is open, so mount = open: it takes real DOM focus then.
 *
 * KEYBOARD: ArrowDown/ArrowUp move the active row and wrap at both ends; Enter activates the active row then
 * closes. Escape and focus-return to the trigger belong to `ToolbarPopover`. On open the active row is the one
 * matching the current value (`item.isApplied`), else index 0.
 *
 * The popover's mousedown guard deliberately keeps DOM focus on the `contenteditable` when the menu opens, so an
 * arrow keydown would also reach ProseMirror and move the real caret behind the open menu - Enter could then apply
 * the command to a different block than the one the user was looking at. Taking focus here means the key is
 * delivered to the panel, never to the editor. ProseMirror's `state.selection` does not depend on DOM focus to stay
 * valid, so moving focus off the editor costs nothing to the command `onSelect` runs when a row is chosen.
 */
const ToolbarMenuList = <TId extends string>({
  items, onSelect, close, dataTestId, header, showFooter,
}: ListProps<TId>): ReturnType<FC> => {
  const [activeIndex, setActiveIndex] = useState(() => Math.max(items.findIndex((item) => item.isApplied), 0));

  const focusOnMount = useCallback((element: HTMLDivElement | null) => element?.focus(), []);

  const handleSelect = useCallback((id: TId) => {
    onSelect(id);
    close();
  }, [close, onSelect]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    // An empty `items` list must not produce `NaN` from `% items.length`.
    if (!items.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % items.length);

      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + items.length) % items.length);

      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[activeIndex];

      if (item) handleSelect(item.id);
    }
  }, [activeIndex, handleSelect, items]);

  return (
    <div
      ref={focusOnMount}
      role="menu"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="mly:flex mly:w-72 mly:flex-col mly:focus:outline-hidden"
    >
      {header && (
        <div className="mly:border-b mly:border-gray-200 mly:bg-soft-gray mly:p-2 mly:text-xs mly:uppercase mly:text-gray-400">
          {header}
        </div>
      )}
      <div className="mly:flex mly:max-h-80 mly:min-h-0 mly:flex-col mly:gap-0.5 mly:overflow-y-auto mly:p-1 mly:no-scrollbar">
        {items.map((item, index) => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              aria-current={item.isApplied}
              aria-label={item.ariaLabel ?? item.title}
              onMouseDown={preventEditorChromeFocusSteal}
              onClick={() => handleSelect(item.id)}
              onMouseEnter={() => setActiveIndex(index)}
              data-testid={`${dataTestId}-item-${item.id}`}
              className={cn(
                'mly:flex mly:items-center mly:gap-2 mly:rounded-md mly:border-0 mly:bg-transparent mly:px-2 mly:py-1 mly:text-left',
                item.isApplied ? 'mly:bg-gray-100 mly:text-gray-950' : 'mly:text-gray-900',
                !item.isApplied && index === activeIndex && 'mly:bg-gray-100',
              )}
            >
              {Icon && (
                <span className="mly:flex mly:h-6 mly:w-6 mly:shrink-0 mly:items-center mly:justify-center">
                  <Icon color="currentColor" width={16} height={16} strokeWidth={1.5} />
                </span>
              )}
              <span className="mly:flex mly:flex-col">
                <span className="mly:text-sm mly:font-medium">{item.title}</span>
                {item.description && <span className="mly:text-xs mly:text-gray-400">{item.description}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {showFooter && (
        <div className="mly:flex mly:items-center mly:gap-1 mly:border-t mly:border-gray-200 mly:py-3 mly:pr-1 mly:pl-5 mly:text-xs mly:text-gray-400">
          <kbd className="mly:rounded-sm mly:border mly:border-gray-200 mly:px-2 mly:py-1 mly:font-medium">↑</kbd>
          <kbd className="mly:rounded-sm mly:border mly:border-gray-200 mly:px-2 mly:py-1 mly:font-medium">↓</kbd>
          <span>to navigate</span>
          <span>·</span>
          <kbd className="mly:rounded-sm mly:border mly:border-gray-200 mly:px-1.5 mly:py-1 mly:font-medium">Enter</kbd>
          <span>to select</span>
        </div>
      )}
    </div>
  );
};

/**
 * Rich icon-trigger menu: a header, rows with an optional icon and description, and an optional keyboard footer.
 * Built on `ToolbarPopover`, so it shares its mouse-focus guard, bubble handling and Escape behaviour; unlike a
 * plain popover it hands focus back to the trigger whenever it closes.
 */
const ToolbarMenu = <TId extends string>({
  trigger, ariaLabel, tooltip, dataTestId, items, onSelect, header, showFooter, className, isDisabled,
}: Props<TId>): ReturnType<FC> => (
  <ToolbarPopover
    trigger={trigger}
    ariaLabel={ariaLabel}
    tooltip={tooltip}
    dataTestId={dataTestId}
    className={className}
    isDisabled={isDisabled}
    shouldRestoreFocus
    panelClassName="mly:overflow-hidden mly:p-0"
    triggerAttributes={{ 'aria-haspopup': 'menu' }}
  >
    {(close) => (
      <ToolbarMenuList
        items={items}
        onSelect={onSelect}
        close={close}
        dataTestId={dataTestId}
        header={header}
        showFooter={showFooter}
      />
    )}
  </ToolbarPopover>
);

export default ToolbarMenu;
