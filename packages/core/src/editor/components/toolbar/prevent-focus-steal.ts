import type { MouseEvent, PointerEvent } from 'react';

/**
 * `preventDefault` on `mousedown` stops the browser moving focus (and with it the live text selection) onto a
 * toolbar button. Keyboard activation goes through `keydown`/`keyup`, so it is unaffected.
 */
export const preventEditorChromeFocusSteal = (event: MouseEvent | PointerEvent): void => {
  event.preventDefault();
};
