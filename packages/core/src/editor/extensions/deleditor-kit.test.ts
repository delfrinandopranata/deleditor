// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeleditorKit, DeleditorKitOptions } from './deleditor-kit';

let editor: Editor | undefined;

const createEditor = (options: DeleditorKitOptions = {}, content = '<p>Hello</p>') => {
  editor = new Editor({
    extensions: [DeleditorKit.configure(options)],
    content,
  });

  return editor;
};

const names = (instance: Editor) =>
  instance.extensionManager.extensions.map((extension) => extension.name);

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

describe('DeleditorKit textAlign', () => {
  it('registers exactly one textAlign and no other duplicate extension name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const all = names(createEditor());

    expect(all.filter((name) => name === 'textAlign')).toHaveLength(1);
    expect(new Set(all).size).toBe(all.length);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('Duplicate extension names');

    warn.mockRestore();
  });

  it('aligns to justify by default', () => {
    const instance = createEditor();

    instance.commands.selectAll();
    instance.commands.setTextAlign('justify');

    expect(instance.getHTML()).toContain('text-align: justify');
  });

  it('takes the types from the option, so a field without a footer can leave it out', () => {
    const instance = createEditor({ textAlign: { types: ['paragraph', 'heading'] } });
    const textAlign = instance.extensionManager.extensions.find(
      (extension) => extension.name === 'textAlign'
    );

    expect(textAlign?.options.types).toEqual(['paragraph', 'heading']);
    expect(textAlign?.options.alignments).toEqual(['left', 'center', 'right', 'justify']);
  });

  it('registers no textAlign when switched off', () => {
    expect(names(createEditor({ textAlign: false }))).not.toContain('textAlign');
  });
});

describe('DeleditorKit link', () => {
  it('autolinks a bare domain with https', () => {
    const instance = createEditor();

    instance.commands.setTextSelection(6);
    instance.commands.insertContent(' example.org ');

    expect(instance.getHTML()).toContain('href="https://example.org"');
  });
});
