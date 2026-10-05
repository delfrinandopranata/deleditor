import { act, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { VariableSuggestionsPopoverRef } from '@/editor/nodes/variable/variable-suggestions-popover';

import { GroupedVariableSuggestionsPopover } from './grouped-variable-suggestions-popover';
import { type Mounted, mount } from './test-utils';

const ITEMS = [
  { name: 'sender.name' },
  { name: 'recipient.name' },
  { name: 'today' },
  { name: 'recipient.email', label: 'Email address' },
];

describe('GroupedVariableSuggestionsPopover', () => {
  let mounted: Mounted;

  afterEach(async () => {
    await mounted.unmount();
  });

  const renderPopover = async (items = ITEMS, onSelectItem = vi.fn()) => {
    const ref = createRef<VariableSuggestionsPopoverRef>();

    mounted = await mount(
      <GroupedVariableSuggestionsPopover ref={ref} items={items} onSelectItem={onSelectItem} />
    );

    return { ref, onSelectItem };
  };

  const rows = () =>
    Array.from(mounted.container.querySelectorAll('button')).map((button) => button.textContent);

  it('lists ungrouped names first, then namespaces alphabetically, keeping source order within one', async () => {
    await renderPopover();

    expect(rows()).toEqual(['today', 'recipient.name', 'Email address', 'sender.name']);
  });

  it('puts a header wherever the namespace changes, and none above an ungrouped name', async () => {
    await renderPopover();

    const headers = Array.from(mounted.container.querySelectorAll('.mly\\:uppercase')).map(
      (node) => node.textContent
    );

    expect(headers).toEqual(['Recipient', 'Sender']);
  });

  it('selects by the rendered order, not the raw one, from the keyboard', async () => {
    const { ref, onSelectItem } = await renderPopover();

    await act(async () => ref.current?.moveDown());
    await act(async () => ref.current?.select());

    expect(onSelectItem).toHaveBeenCalledWith({ name: 'recipient.name' });
  });

  it('wraps round at either end', async () => {
    const { ref, onSelectItem } = await renderPopover();

    await act(async () => ref.current?.moveUp());
    await act(async () => ref.current?.select());

    expect(onSelectItem).toHaveBeenCalledWith({ name: 'sender.name' });
  });

  it('selects the clicked row by the rendered order', async () => {
    const { onSelectItem } = await renderPopover();

    await act(async () => {
      (mounted.container.querySelectorAll('button')[3] as HTMLElement).click();
    });

    expect(onSelectItem).toHaveBeenCalledWith({ name: 'sender.name' });
  });

  it('says so when there is nothing to pick', async () => {
    await renderPopover([]);

    expect(mounted.container.textContent).toContain('No result');
  });
});
