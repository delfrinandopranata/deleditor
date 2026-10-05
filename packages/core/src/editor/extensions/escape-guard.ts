import { type Editor, Extension } from '@tiptap/core';

export interface EscapeGuardOptions {
  /** Floating UI whose Escape belongs to it, not to the host. @default the suggestion popup and Radix popper */
  floatingSelector: string;
}

/**
 * Per editor, not in `addStorage`: this is one module-level extension and Tiptap 2 builds its storage once per
 * extension instance, so every editor on the page would share a single remover and destroying one editor would
 * remove another's listener while leaking its own.
 */
const removerByEditor = new WeakMap<Editor, () => void>();

/**
 * An Escape that an open suggestion menu (the "/" and "@" pickers close on it and call `preventDefault`) or a
 * Radix popover has already used must not also reach the host's own Escape listener: the drawers and modals
 * that embed the editor listen on `window` and would close, losing the author's edits. A bubble listener on
 * `document` runs after those inner handlers and before `window`.
 */
export const EscapeGuard = Extension.create<EscapeGuardOptions>({
  name: 'escapeGuard',

  addOptions() {
    return {
      floatingSelector: '.tippy-box, [data-radix-popper-content-wrapper]',
    };
  },

  onCreate() {
    const { floatingSelector } = this.options;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;

      if (event.key !== 'Escape' || !event.defaultPrevented || !target) return;

      if (
        this.editor.view.dom.contains(target) ||
        target.closest(floatingSelector)
      ) {
        event.stopPropagation();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    removerByEditor.set(this.editor, () =>
      document.removeEventListener('keydown', handleKeyDown)
    );
  },

  onDestroy() {
    removerByEditor.get(this.editor)?.();
    removerByEditor.delete(this.editor);
  },
});
