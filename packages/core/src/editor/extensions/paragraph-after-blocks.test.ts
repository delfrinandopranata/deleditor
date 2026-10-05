// @vitest-environment jsdom
import { Editor, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { ParagraphAfterBlocks } from './paragraph-after-blocks';

const Button = Node.create({ name: 'button', group: 'block', atom: true, renderHTML: () => ['div', {}] });
const Image = Node.create({ name: 'image', group: 'block', atom: true, renderHTML: () => ['img'] });
const Table = Node.create({ name: 'table', group: 'block', atom: true, renderHTML: () => ['table'] });
const Column = Node.create({ name: 'column', content: 'block+', renderHTML: () => ['div', 0] });
const Columns = Node.create({ name: 'columns', group: 'block', content: 'column+', renderHTML: () => ['div', 0] });

const createEditor = (content: object[]) =>
  new Editor({
    extensions: [StarterKit, Button, Image, Table, Column, Columns, ParagraphAfterBlocks],
    content: { type: 'doc', content },
  });

const types = (editor: Editor) => (editor.getJSON().content ?? []).map((node) => node.type);

const text = (value: string) => ({ type: 'paragraph', content: [{ type: 'text', text: value }] });

describe('ParagraphAfterBlocks', () => {
  it.each(['button', 'horizontalRule', 'table'])('adds a trailing paragraph after an inserted %s', (type) => {
    const editor = createEditor([text('Hi')]);

    editor.commands.insertContentAt(editor.state.doc.content.size, { type });

    expect(types(editor)).toEqual(['paragraph', type, 'paragraph']);

    editor.destroy();
  });

  it('adds a paragraph between a block the author inserts and a block already below it', () => {
    const editor = createEditor([text('Hi'), { type: 'image' }, text('Bye')]);

    editor.commands.insertContentAt(editor.state.doc.child(0).nodeSize, { type: 'button' });

    expect(types(editor)).toEqual(['paragraph', 'button', 'paragraph', 'image', 'paragraph']);

    editor.destroy();
  });

  it('leaves blocks that already sit together alone when the author edits elsewhere', () => {
    const editor = createEditor([{ type: 'image' }, { type: 'horizontalRule' }, { type: 'button' }, text('Hi')]);

    editor.commands.insertContentAt(editor.state.doc.content.size - 1, '!');

    expect(types(editor)).toEqual(['image', 'horizontalRule', 'button', 'paragraph']);

    editor.destroy();
  });

  it('does not split an inserted run of blocks, only closes it', () => {
    const editor = createEditor([text('Hi')]);

    editor.commands.insertContentAt(editor.state.doc.content.size, [{ type: 'image' }, { type: 'horizontalRule' }]);

    expect(types(editor)).toEqual(['paragraph', 'image', 'horizontalRule', 'paragraph']);

    editor.destroy();
  });

  it('puts the paragraph after inserted columns, not inside their last column', () => {
    const editor = createEditor([text('Hi')]);

    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: 'columns',
      content: [
        { type: 'column', content: [{ type: 'button' }] },
        { type: 'column', content: [text('CAO')] },
      ],
    });

    const columns = editor.getJSON().content?.[1];

    expect(types(editor)).toEqual(['paragraph', 'columns', 'paragraph']);
    expect(columns?.content?.[1].content?.map((node) => node.type)).toEqual(['paragraph']);

    editor.destroy();
  });

  it('keeps a paragraph under the last block of the email', () => {
    const editor = createEditor([text('Hi'), { type: 'button' }]);

    editor.commands.insertContentAt(1, '!');

    expect(types(editor)).toEqual(['paragraph', 'button', 'paragraph']);

    editor.destroy();
  });

  it('takes the non-text block names from the option', () => {
    const editor = new Editor({
      extensions: [StarterKit, Button, ParagraphAfterBlocks.configure({ blocks: [] })],
      content: { type: 'doc', content: [text('Hi')] },
    });

    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'button' });

    expect(types(editor)).toEqual(['paragraph', 'button']);

    editor.destroy();
  });

  it('settles: a document already in shape gets no appended transaction', () => {
    const editor = createEditor([{ type: 'button' }, text('Hi')]);
    const plugin = editor.state.plugins.find((candidate) => (candidate as unknown as { key: string }).key.startsWith('paragraphAfterBlocks'));
    const tr = editor.state.tr.insertText('y', editor.state.doc.content.size - 1);
    const appendTransaction = plugin?.spec.appendTransaction;

    expect(appendTransaction?.([tr], editor.state, editor.state.apply(tr))).toBeNull();

    editor.destroy();
  });

  it('ignores transactions flagged addToHistory false', () => {
    const editor = createEditor([{ type: 'paragraph' }]);

    editor.view.dispatch(
      editor.state.tr.insert(editor.state.doc.content.size, editor.state.schema.nodes.button.create()).setMeta('addToHistory', false),
    );

    expect(types(editor)).toEqual(['paragraph', 'button']);

    editor.destroy();
  });
});
