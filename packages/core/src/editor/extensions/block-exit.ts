import { Extension, type Editor } from '@tiptap/core';
import { NodeSelection, Selection, TextSelection, type EditorState } from '@tiptap/pm/state';

/** End position of the top-level block holding the selection (the selection itself for a top-level node). */
const getTopLevelBlockEnd = ({ selection }: EditorState) =>
  selection.$to.depth === 0 ? selection.to : selection.$to.after(1);

const appendParagraph = (editor: Editor) => {
  const { state, view } = editor;
  const blockEnd = getTopLevelBlockEnd(state);
  const below = state.doc.nodeAt(blockEnd);

  // An empty line already below (ParagraphAfterBlocks keeps one) is where the caret goes: a second would stack.
  if (below?.type.name === 'paragraph' && below.content.size === 0) {
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, blockEnd + 1)).scrollIntoView());

    return true;
  }

  // A raw insert, not `insertContentAt`: Tiptap shifts an empty block inserted right after a selected first
  // node to before it, so Enter on a leading divider put the new line above the divider.
  const tr = state.tr.insert(blockEnd, state.schema.nodes.paragraph.create());

  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, blockEnd + 1)).scrollIntoView());

  return true;
};

/**
 * Enter on an empty last paragraph of a `section` drops that paragraph and moves the caret to the paragraph
 * after the section (inserting one when none follows). Columns are left alone: their Enter stays inside the cell.
 */
const exitSection = (editor: Editor) => {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  const { parent } = $from;
  const container = $from.depth >= 2 ? $from.node(-1) : null;

  if (!empty || parent.type.name !== 'paragraph' || parent.content.size > 0) return false;
  if (container?.type.name !== 'section' || container.childCount < 2 || container.lastChild !== parent) return false;

  const tr = state.tr.delete($from.before(), $from.after());
  const sectionEnd = tr.mapping.map($from.after(-1));
  const below = tr.doc.nodeAt(sectionEnd);

  if (below?.type.name !== 'paragraph') tr.insert(sectionEnd, state.schema.nodes.paragraph.create());

  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, sectionEnd + 1)).scrollIntoView());

  return true;
};

/**
 * Per editor, not in `addStorage`: this is one module-level extension and Tiptap 2 builds its storage once per
 * extension instance, so every editor on the page would share a single remover and destroying one editor would
 * remove another's listener while leaking its own.
 */
const removerByEditor = new WeakMap<Editor, () => void>();

/**
 * Lets the author leave the last block of the email: Enter or ArrowDown on a selected block (button, image,
 * divider ...) and ArrowDown from the last line of the document append an empty paragraph after it.
 * Lower priority than the slash menu so an open palette keeps its own Enter / ArrowDown handling.
 */
export const BlockExit = Extension.create({
  name: 'blockExit',
  priority: 50,
  onCreate() {
    // A selected block is a node view whose own <button> takes DOM focus, so its key presses never reach
    // ProseMirror's keymap - they have to be caught on the editor DOM instead.
    const handleKeyDown = (event: KeyboardEvent) => {
      const isExitKey = event.key === 'Enter' || event.key === 'ArrowDown';
      const target = event.target instanceof HTMLElement ? event.target : null;

      const { selection } = this.editor.state;
      const isBlockSelected = selection instanceof NodeSelection && selection.$from.depth === 0;

      if (!isExitKey || !isBlockSelected || target?.matches('input, textarea, select')) return;

      if (getTopLevelBlockEnd(this.editor.state) !== this.editor.state.doc.content.size && event.key === 'ArrowDown') return;

      event.preventDefault();
      appendParagraph(this.editor);
    };

    const { dom } = this.editor.view;

    dom.addEventListener('keydown', handleKeyDown, true);
    removerByEditor.set(this.editor, () => dom.removeEventListener('keydown', handleKeyDown, true));
  },
  onDestroy() {
    removerByEditor.get(this.editor)?.();
    removerByEditor.delete(this.editor);
  },
  addKeyboardShortcuts() {
    return {
      ArrowDown: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $to } = selection;

        if (selection instanceof NodeSelection || !selection.empty || !view.endOfTextblock('down')) return false;

        // Another cursor position below (the next table row, list item or column) means the key still has
        // somewhere to go inside the block. A gap cursor sits at the top level, where only the document end counts.
        const hasPositionBelow = $to.depth > 0
          ? Selection.findFrom(state.doc.resolve($to.after()), 1) !== null
          : getTopLevelBlockEnd(state) !== state.doc.content.size;

        if (hasPositionBelow) return false;

        // Only an empty paragraph of the document itself is "already the exit": one inside the last table cell
        // or list item still needs a paragraph after its block.
        const isEmptyLastParagraph = $to.depth === 1
          && $to.parent.type.name === 'paragraph'
          && $to.parent.content.size === 0;

        if (isEmptyLastParagraph) return false;

        return appendParagraph(this.editor);
      },
    };
  },
});

/**
 * Enter on an empty last line of a section leaves it. Above StarterKit's keymap (priority 100), whose
 * `liftEmptyBlock` would otherwise run first and always create a fresh paragraph instead of reusing the one below.
 * Safe over the slash menu: an open palette means the line holds the typed "/", so it is never empty.
 */
export const SectionExit = Extension.create({
  name: 'sectionExit',
  priority: 110,
  addKeyboardShortcuts() {
    return { Enter: () => exitSection(this.editor) };
  },
});
