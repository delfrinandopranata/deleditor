import { FC, useCallback } from 'react';

import { cn } from '@/editor/utils/classname';

import { preventEditorChromeFocusSteal } from './prevent-focus-steal';

interface Props {
  color: string;
  ariaLabel: string;
  isSelected: boolean;
  onSelect: (color: string) => void;
  dataTestId: string;
}

/** One 28px colour swatch in a picker panel - presets and "Recently used" share it. */
const ColorSwatchButton: FC<Props> = ({ color, ariaLabel, isSelected, onSelect, dataTestId }) => {
  const handleClick = useCallback(() => onSelect(color), [color, onSelect]);

  return (
    <button
      type="button"
      onMouseDown={preventEditorChromeFocusSteal}
      onClick={handleClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      aria-current={isSelected}
      data-testid={dataTestId}
      className={cn(
        'mly:h-7 mly:w-7 mly:rounded-sm mly:border mly:p-0',
        isSelected ? 'mly:border-gray-900 mly:ring-1 mly:ring-gray-900' : 'mly:border-gray-300',
      )}
      style={{ backgroundColor: color }}
    />
  );
};

export default ColorSwatchButton;
