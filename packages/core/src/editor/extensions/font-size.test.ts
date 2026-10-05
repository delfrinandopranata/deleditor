// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import TextStyle from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { FontSize } from './font-size';

let editor: Editor;

const createEditor = (content: string) =>
  new Editor({
    // Color is what puts a `color` attribute on textStyle; without it there is
    // no second attribute for fontSize to displace, so the test proves nothing.
    extensions: [StarterKit, TextStyle, Color, FontSize],
    content,
  });

const textStyleMark = () =>
  editor.getJSON().content?.[0]?.content?.[0]?.marks?.find((mark) => mark.type === 'textStyle');

afterEach(() => {
  editor.destroy();
});

/**
 * `addGlobalAttributes` must ADD `fontSize` onto the existing `textStyle` mark rather than declare a competing
 * one, so the mark's other attributes survive.
 */
describe('FontSize', () => {
  it('setFontSize sets fontSize on the textStyle mark without displacing its other attributes', () => {
    editor = createEditor('<p><span style="color: red">Hello</span></p>');

    editor.commands.selectAll();
    editor.commands.setFontSize('14px');

    expect(textStyleMark()?.attrs?.fontSize).toBe('14px');
    expect(textStyleMark()?.attrs?.color).toBe('red');
  });

  it('unsetFontSize clears the attribute again', () => {
    editor = createEditor('<p>Hello</p>');

    editor.commands.selectAll();
    editor.commands.setFontSize('14px');
    editor.commands.unsetFontSize();

    expect(textStyleMark()?.attrs?.fontSize ?? null).toBeNull();
  });

  it('round-trips through parseHTML - a saved-and-reloaded template keeps its font size', () => {
    editor = createEditor('<p><span style="font-size: 20px">Big</span></p>');

    expect(textStyleMark()?.attrs?.fontSize).toBe('20px');
    expect(editor.getHTML()).toContain('font-size: 20px');
  });
});
