import type { FC, ReactNode } from 'react';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/editor/components/ui/tooltip';

/** Hover delay before a toolbar tooltip opens; focus opens it straight away. */
const TOOLTIP_DELAY_MS = 700;

/** One delay group for the whole bar: once a tooltip is open, its neighbours open without waiting. */
export const ToolbarTooltipProvider: FC<{ children: ReactNode }> = ({ children }) => (
  <TooltipProvider delayDuration={TOOLTIP_DELAY_MS} skipDelayDuration={300}>
    {children}
  </TooltipProvider>
);

interface Props {
  /** Sentence-case, no full stop. */
  content: string;
  /** The control's own button/trigger - its `aria-label` is untouched; this is additive only. */
  children: ReactNode;
}

/** Wraps a single toolbar control. The child must be one element that takes a ref, such as a `<button>`. */
const ToolbarTooltip: FC<Props> = ({ content, children }) => (
  <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent sideOffset={8}>{content}</TooltipContent>
  </Tooltip>
);

export default ToolbarTooltip;
