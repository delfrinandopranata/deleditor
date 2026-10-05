'use client';

import { Braces } from 'lucide-react';
import {
  forwardRef,
  type MouseEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';

import type { Variable } from '@/editor/nodes/variable/variable';
import type {
  VariableSuggestionsPopoverProps,
  VariableSuggestionsPopoverRef,
  VariableSuggestionsPopoverType,
} from '@/editor/nodes/variable/variable-suggestions-popover';
import { cn } from '@/editor/utils/classname';

interface GroupedItem {
  item: Variable;
  groupLabel: string | null;
}

/** The part of a dotted name before its first full stop; a name with none belongs to no group. */
const namespaceOf = (name: string): string => (name.includes('.') ? name.split('.')[0] : '');

const formatNamespaceLabel = (namespace: string): string =>
  namespace
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_.]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());

/** Stable-sorts items by group: ungrouped names first, then namespaces alphabetically. */
const sortItemsByGroup = (items: Variable[]): Variable[] =>
  items
    .map((item, index) => ({ item, index, namespace: namespaceOf(item.name) }))
    .sort((a, b) => {
      if (a.namespace === b.namespace) return a.index - b.index;
      if (a.namespace === '') return -1;
      if (b.namespace === '') return 1;

      return a.namespace.localeCompare(b.namespace) || a.index - b.index;
    })
    .map(({ item }) => item);

/** One row per item (already group-sorted), with a group header wherever the namespace changes. */
const groupItems = (items: Variable[]): GroupedItem[] =>
  items.map((item, index) => {
    const namespace = namespaceOf(item.name);
    const previousNamespace = index > 0 ? namespaceOf(items[index - 1].name) : '';

    if (namespace === '' || namespace === previousNamespace) return { item, groupLabel: null };

    return { item, groupLabel: formatNamespaceLabel(namespace) };
  });

/**
 * The `@`-suggestion list grouped by namespace - `recipient.name` and `recipient.email` under "Recipient" -
 * with ungrouped names first. The default popover renders a flat list and exposes no grouping hook, only a full
 * replacement, wired through `variableSuggestionsPopover` on `VariableExtension`.
 */
export const GroupedVariableSuggestionsPopover: VariableSuggestionsPopoverType = forwardRef<
  VariableSuggestionsPopoverRef,
  VariableSuggestionsPopoverProps
>(({ items, onSelectItem }, ref) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  // Rendered order - keyboard nav and click selection must index into THIS, not the raw `items` prop.
  const sortedItems = useMemo(() => sortItemsByGroup(items), [items]);
  const groupedItems = useMemo(() => groupItems(sortedItems), [sortedItems]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  useImperativeHandle(ref, () => ({
    moveUp: () =>
      setSelectedIndex((current) => (current + sortedItems.length - 1) % sortedItems.length),
    moveDown: () => setSelectedIndex((current) => (current + 1) % sortedItems.length),
    select: () => {
      const item = sortedItems[selectedIndex];

      if (item) onSelectItem(item);
    },
  }));

  const handleListClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
      const index = target ? Number(target.dataset.index) : NaN;
      const item = sortedItems[index];

      if (item) onSelectItem(item);
    },
    [sortedItems, onSelectItem]
  );

  return (
    <div className="mly:z-50 mly:w-64 mly:rounded-lg mly:border mly:border-gray-200 mly:bg-white mly:shadow-md">
      <div
        className="mly:scrollbar-thin mly:scrollbar-track-transparent mly:scrollbar-thumb-gray-200 mly:max-h-52 mly:overflow-y-auto mly:p-1"
        onClick={handleListClick}
      >
        {items.length === 0 && (
          <div className="mly:flex mly:h-7 mly:items-center mly:px-2 mly:text-left mly:font-mono mly:text-[13px] mly:text-gray-900">
            No result
          </div>
        )}
        {groupedItems.map(({ item, groupLabel }, index) => (
          <div key={item.name}>
            {groupLabel && (
              <div className="mly:px-2 mly:pt-2 mly:pb-1 mly:text-xs mly:uppercase mly:text-gray-500">
                {groupLabel}
              </div>
            )}
            <button
              type="button"
              data-index={index}
              className={cn(
                'mly:flex mly:w-full mly:items-center mly:gap-2 mly:rounded-md mly:px-2 mly:py-1 mly:text-left mly:font-mono mly:text-sm mly:text-gray-900 mly:hover:bg-soft-gray',
                index === selectedIndex ? 'mly:bg-soft-gray' : 'mly:bg-white'
              )}
            >
              <Braces className="mly:size-3 mly:shrink-0 mly:stroke-[2.5] mly:text-rose-600" />
              <span className="mly:min-w-0 mly:truncate">{item.label || item.name}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
});

GroupedVariableSuggestionsPopover.displayName = 'GroupedVariableSuggestionsPopover';
