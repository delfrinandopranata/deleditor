// @vitest-environment jsdom
import { Editor, Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it, vi } from 'vitest';
import { hasTextHtml, PasteFromOffice } from './paste-from-office';

const WORD_TABLE = '<table><tr><td><p>Cell</p></td></tr></table>';

/** Stands in for the `ImageUploadExtension`: takes any clipboard file, as its `handlePaste` does. */
const createImageTaker = (onImage: () => void) =>
  Extension.create({
    name: 'imageTaker',
    priority: 100,
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            handlePaste: (_view, event) => {
              if (!event.clipboardData?.files.length) return false;

              onImage();

              return true;
            },
          },
        }),
      ];
    },
  });

const paste = (editor: Editor, html: string, files: File[]) => {
  const event = new Event('paste', { bubbles: true, cancelable: true });

  Object.defineProperty(event, 'clipboardData', {
    value: {
      files,
      types: ['text/html'],
      getData: (type: string) => (type === 'text/html' ? html : ''),
    },
  });
  editor.view.dom.dispatchEvent(event);
};

describe('PasteFromOffice', () => {
  const png = new File(['x'], 'image.png', { type: 'image/png' });

  it('tells HTML that carries text from a lone image', () => {
    expect(hasTextHtml(WORD_TABLE)).toBe(true);
    expect(hasTextHtml('<meta charset="utf-8"><img src="a.png">')).toBe(false);
    expect(hasTextHtml('  ')).toBe(false);
  });

  it('pastes a Word table as a table when the clipboard also offers a PNG', () => {
    const onImage = vi.fn();
    const editor = new Editor({
      extensions: [StarterKit, createImageTaker(onImage), PasteFromOffice],
      content: '<p></p>',
    });

    paste(editor, WORD_TABLE, [png]);

    expect(onImage).not.toHaveBeenCalled();
    expect(editor.state.doc.textContent).toBe('Cell');

    editor.destroy();
  });

  it.each([
    ['only a file', '', [png]],
    ['HTML that is just an image', '<img src="a.png">', [png]],
  ])('still hands the image on when the clipboard has %s', (_label, html, files) => {
    const onImage = vi.fn();
    const editor = new Editor({
      extensions: [StarterKit, createImageTaker(onImage), PasteFromOffice],
      content: '<p></p>',
    });

    paste(editor, html, files);

    expect(onImage).toHaveBeenCalledTimes(1);

    editor.destroy();
  });
});
