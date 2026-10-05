import { type RefObject, useEffect } from 'react';

const NUMBER_INPUT_SELECTOR = 'input[type="number"]';

/**
 * Keys that put an exponent or sign into a number input. The decimal point is allowed: blocking it silently
 * drops the dot, so "333.6" arrived as 3336 and jumped to the width cap. A fraction is rounded to a whole
 * pixel by `ImageSizing` instead.
 */
const NON_INTEGER_KEYS = new Set([',', 'e', 'E', '+', '-']);

const NON_NUMERIC = /[^\d.]/;

const isNumberInput = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.matches(NUMBER_INPUT_SELECTOR);

/**
 * Every number input the editor renders (image width and height, spacer height, paddings) refuses a sign or
 * exponent, so a size is always a positive number. They are the node views' own fields and take no prop for
 * it, so the guard listens on the surface that holds them, in the capture phase.
 */
export const useNumberInputGuard = (surfaceRef: RefObject<HTMLElement | null>, isEnabled: boolean) => {
  useEffect(() => {
    const surface = surfaceRef.current;

    if (!isEnabled || !surface) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      // A chord is a shortcut, not typing: Ctrl / Cmd with "-" or "+" is the browser's zoom.
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (isNumberInput(event.target) && NON_INTEGER_KEYS.has(event.key)) event.preventDefault();
    };

    const handlePaste = (event: ClipboardEvent) => {
      if (!isNumberInput(event.target)) return;

      const pasted = event.clipboardData?.getData('text') ?? '';

      if (NON_NUMERIC.test(pasted)) event.preventDefault();
    };

    surface.addEventListener('keydown', handleKeyDown, true);
    surface.addEventListener('paste', handlePaste, true);

    return () => {
      surface.removeEventListener('keydown', handleKeyDown, true);
      surface.removeEventListener('paste', handlePaste, true);
    };
  }, [isEnabled, surfaceRef]);
};
