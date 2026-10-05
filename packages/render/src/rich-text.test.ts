import { isBlankRichTextHtml, stripEditorClasses } from './rich-text';

describe('stripEditorClasses', () => {
  it('drops the editor-only mly: classes and keeps the rest', () => {
    expect(stripEditorClasses('<p class="mly:text-base keep mly:mb-4">Hi</p>')).toBe('<p class="keep">Hi</p>');
  });

  it('removes a class attribute left empty', () => {
    expect(stripEditorClasses('<p class="mly:text-base">Hi</p>')).toBe('<p>Hi</p>');
  });
});

describe('isBlankRichTextHtml', () => {
  it.each(['', '<p></p>', '<p>&nbsp;</p>', '<p>  </p><p><br></p>'])('treats %j as blank', (html) => {
    expect(isBlankRichTextHtml(html)).toBe(true);
  });

  it.each(['<p>Hi</p>', '<p></p><img src="a.png">', '<table></table>'])('treats %j as content', (html) => {
    expect(isBlankRichTextHtml(html)).toBe(false);
  });
});
