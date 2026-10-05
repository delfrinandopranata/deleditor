// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { ButtonExtension } from './button';

let editor: Editor;

const createEditor = (defaultButtonColor?: string) =>
  new Editor({
    extensions: [
      StarterKit,
      defaultButtonColor === undefined
        ? ButtonExtension
        : ButtonExtension.configure({ defaultButtonColor }),
    ],
    content: {
      type: 'doc',
      content: [
        { type: 'button', attrs: { buttonColor: '#123456' } },
        { type: 'paragraph' },
      ],
    },
  });

const buttonColours = () =>
  (editor.getJSON().content ?? [])
    .filter((node) => node.type === 'button')
    .map((node) => node.attrs?.buttonColor);

afterEach(() => {
  editor.destroy();
});

describe('ButtonExtension defaultButtonColor', () => {
  it('inserts a button with the configured colour and leaves a stored button untouched', () => {
    editor = createEditor('#0f62fe');

    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.setButton();

    expect(buttonColours()).toContain('#0f62fe');
    expect(buttonColours()).toContain('#123456');
  });

  it('inserts a button with no colour when none is configured', () => {
    editor = createEditor();

    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.setButton();

    expect(buttonColours()).toEqual(['#123456', null]);
  });
});

describe('ButtonExtension popover mousedown', () => {
  it('leaves a mousedown inside the popover to the popover, and any other to ProseMirror', () => {
    editor = createEditor();

    const plugin = editor.state.plugins.find(
      (candidate) => candidate.props.handleDOMEvents?.mousedown
    );

    document.body.innerHTML =
      '<div data-type="button"><div role="dialog"><span id="in"></span></div><i id="out"></i></div>';

    const run = (id: string) => {
      const event = new MouseEvent('mousedown');

      Object.defineProperty(event, 'target', { value: document.getElementById(id) });

      return plugin?.props.handleDOMEvents?.mousedown?.call(plugin, editor.view, event);
    };

    expect(run('in')).toBe(true);
    expect(run('out')).toBe(false);
  });
});
