// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import BubbleMenuExtension from '@tiptap/extension-bubble-menu';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUBBLE_MENU_UPDATE_DELAY } from './bubble-menu-defaults';

/**
 * `BubbleMenuView.destroy()` does not clear its pending debounce timer, so a
 * timer scheduled by the last selection change outlives the editor and runs
 * `shouldShow` against a destroyed `EditorView`.
 *
 * The delay has to be above zero for that timer to exist at all, which is why
 * every bubble menu here is created with none. These tests measure that
 * difference directly: a selection at the library's own default queues one more
 * timer than at zero, and it is still queued once the editor is gone.
 */
const mount = (updateDelay: number) => {
  const element = document.createElement('div');
  document.body.append(element);

  return new Editor({
    element: document.createElement('div'),
    extensions: [
      StarterKit,
      BubbleMenuExtension.configure({ element, updateDelay }),
    ],
    content: '<p>Hello there</p>',
  });
};

/** Mirrors a drag-select followed by the editor being unmounted. */
const timersLeftAfterTeardown = (updateDelay: number) => {
  const editor = mount(updateDelay);

  const baseline = vi.getTimerCount();
  editor.commands.setTextSelection({ from: 1, to: 6 });
  editor.destroy();

  return vi.getTimerCount() - baseline;
};

const LIBRARY_DEFAULT_DELAY = 250;

describe('bubble menu teardown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('creates every bubble menu with no update delay', () => {
    expect(BUBBLE_MENU_UPDATE_DELAY).toBe(0);
  });

  /**
   * The fix. One timer here is tippy's, scheduled whatever the delay; the
   * debounce timer is the one that must not be added.
   */
  it('schedules no debounce timer that can outlive the editor', () => {
    expect(timersLeftAfterTeardown(BUBBLE_MENU_UPDATE_DELAY)).toBe(1);
  });

  /**
   * The bug, recorded so that reintroducing a delay fails here rather than in
   * someone's modal. Strictly more is left pending than at zero.
   */
  it('leaves an extra timer pending at the library default', () => {
    expect(timersLeftAfterTeardown(LIBRARY_DEFAULT_DELAY)).toBeGreaterThan(
      timersLeftAfterTeardown(BUBBLE_MENU_UPDATE_DELAY),
    );
  });

  it('runs whatever is still queued after destroy without throwing', () => {
    const editor = mount(BUBBLE_MENU_UPDATE_DELAY);
    editor.commands.setTextSelection({ from: 1, to: 6 });
    editor.destroy();

    expect(() => vi.runAllTimers()).not.toThrow();
  });
});
