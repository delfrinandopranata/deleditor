'use client';

import { NodeViewWrapper } from '@tiptap/react';
import type { NodeViewProps } from '@tiptap/core';
import type { FC } from 'react';

import { DEFAULT_RENDER_VARIABLE_FUNCTION } from '@/editor/nodes/variable/variable';

/**
 * The stock variable view wraps the chip in a popover whose inputs rewrite the variable id and fallback.
 * An inserted variable is fixed, so this renders the same chip with no popover - it can only be deleted whole.
 */
export const ReadOnlyVariableView: FC<NodeViewProps> = ({ node, editor }) => (
  <NodeViewWrapper
    className="react-component mly:inline-block mly:leading-none"
    draggable="false"
    contentEditable={false}
  >
    {DEFAULT_RENDER_VARIABLE_FUNCTION({
      variable: {
        name: node.attrs.id,
        required: node.attrs.required,
        valid: true,
        label: node.attrs.label,
      },
      fallback: node.attrs.fallback,
      editor,
      from: 'content-variable',
    })}
  </NodeViewWrapper>
);
