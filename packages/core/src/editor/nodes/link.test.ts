// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import Underline from '@tiptap/extension-underline';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedLinkHref, LinkExtension } from './link';

let editor: Editor;

beforeEach(() => {
  editor = new Editor({
    extensions: [StarterKit, Underline, LinkExtension],
    content: '<p>Hello</p>',
  });
  editor.commands.selectAll();
});

afterEach(() => {
  editor.destroy();
});

describe('LinkExtension href validation', () => {
  it('applies a scheme-less address with a path, as the bubble link input does', () => {
    editor.chain().setLink({ href: 'example.org/a' }).setUnderline().run();

    expect(editor.getAttributes('link').href).toBe('example.org/a');
    expect(editor.isActive('underline')).toBe(true);
  });

  it('applies every prefix typed on the way to the address', () => {
    ['e', 'example.org', 'example.org/', 'example.org/a'].forEach((href) => {
      editor.chain().setLink({ href }).run();

      expect(editor.getAttributes('link').href).toBe(href);
    });
  });

  it('still refuses a script scheme, including with embedded whitespace', () => {
    expect(editor.chain().setLink({ href: 'javascript:alert(1)' }).run()).toBe(false);
    expect(editor.chain().setLink({ href: 'java\tscript:alert(1)' }).run()).toBe(false);
    expect(editor.isActive('link')).toBe(false);
  });

  it('accepts mailto, tel and https addresses', () => {
    ['mailto:a@b.co', 'tel:+6561234567', 'https://example.org/a'].forEach((href) => {
      editor.chain().setLink({ href }).run();

      expect(editor.getAttributes('link').href).toBe(href);
    });
  });

  it('allows a missing href without asking the default validator, as Tiptap does', () => {
    const defaultValidate = vi.fn().mockReturnValue(false);

    expect(
      [null, undefined, ''].map((href) => isAllowedLinkHref(href, { defaultValidate }))
    ).toEqual([true, true, true]);
    expect(defaultValidate).not.toHaveBeenCalled();
  });

  it('autolinks a bare domain typed in a paragraph with https', () => {
    editor.commands.setTextSelection(6);
    editor.commands.insertContent(' example.org ');

    expect(editor.getHTML()).toContain('href="https://example.org"');
  });

  it('links a bare domain pasted over a selection with https', () => {
    editor.view.pasteText('example.org', new Event('paste') as ClipboardEvent);

    expect(editor.getAttributes('link').href).toBe('https://example.org');
  });
});

describe('LinkExtension guard', () => {
  it('leaves no link mark behind when a second link mark command follows a refused href', () => {
    editor.chain().setLink({ href: 'javascript:alert(1)' }).setMark('link', { isUrlVariable: false }).run();

    expect(editor.getJSON().content?.[0].content?.[0].marks?.some((mark) => mark.type === 'link')).toBeFalsy();
    expect(editor.getHTML()).not.toContain('<a');
  });

  it('renders the link mark left with no href after a refused href, without throwing', () => {
    expect(() => {
      editor.chain().setLink({ href: 'javascript:alert(1)' }).setMark('link', { isUrlVariable: false }).run();
    }).not.toThrow();
    expect(editor.getHTML()).not.toContain('javascript:');
  });

  it('keeps a link whose href is allowed', () => {
    editor.chain().setLink({ href: 'example.org/a' }).run();

    expect(editor.getAttributes('link').href).toBe('example.org/a');
  });
});
