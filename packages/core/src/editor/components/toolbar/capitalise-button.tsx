import { FC, useCallback, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { ALargeSmall } from 'lucide-react';

import { TextCaseMode } from '@/editor/extensions/capitalise';

import ToolbarMenu, { type ToolbarMenuItem } from './toolbar-menu';

interface Props {
  editor: Editor;
  selectionTick: number;
}

/**
 * These labels are intentionally styled strings that demonstrate their own transform - not ordinary UI copy - so
 * they are exempt from the usual sentence-case menu-row rule.
 */
const TEXT_CASE_ITEMS: { id: TextCaseMode; title: string; ariaLabel: string }[] = [
  { id: TextCaseMode.Sentence, title: 'Sentence case.', ariaLabel: 'Sentence case' },
  { id: TextCaseMode.Lower, title: 'lowercase', ariaLabel: 'Lowercase' },
  { id: TextCaseMode.Upper, title: 'UPPERCASE', ariaLabel: 'Uppercase' },
  { id: TextCaseMode.Title, title: 'Capitalise Each Word', ariaLabel: 'Capitalise each word' },
  { id: TextCaseMode.Toggle, title: 'tOGGLE cASE', ariaLabel: 'Toggle case' },
];

/** Text case menu - five one-shot transforms bound to `setTextCase(mode)`, disabled on an empty selection. */
const CapitaliseButton: FC<Props> = ({ editor, selectionTick }) => {
  const isDisabled = useMemo(
    () => editor.state.selection.empty,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, selectionTick],
  );

  const items = useMemo<ToolbarMenuItem<TextCaseMode>[]>(() => TEXT_CASE_ITEMS.map(({ id, title, ariaLabel }) => ({
    id,
    title,
    isApplied: false,
    ariaLabel,
  })), []);

  const handleSelect = useCallback((id: TextCaseMode) => {
    editor.chain().focus().setTextCase(id).run();
  }, [editor]);

  return (
    <ToolbarMenu
      ariaLabel="Text case"
      tooltip="Text case"
      dataTestId="deleditor-toolbar-capitalise"
      trigger={<ALargeSmall color="currentColor" width={13} height={13} strokeWidth={2.5} />}
      items={items}
      onSelect={handleSelect}
      isDisabled={isDisabled}
    />
  );
};

export default CapitaliseButton;
