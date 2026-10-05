/**
 * The boundary between the editor's document and plain, semantic HTML for a host that stores prose rather
 * than an email.
 *
 * The email renderer's output is a dead end for that: nested tables, inlined CSS, a fixed 600px canvas.
 * Re-opening it in the editor would show the author raw markup, because {@link htmlToDoc} keeps tables,
 * stylesheets, unknown tags and unrecognised inline styling verbatim in an `htmlCodeBlock`.
 *
 * So such a host takes the document as HTML off the Tiptap instance underneath (`editor.getHTML()`) and does
 * not use the email renderer. The nodes are Tiptap's own with extra attributes that render nothing at their
 * defaults, so what comes out is ordinary `<p>`, `<h2>`, `<ul>`, `<a>`, `<img>` — which {@link htmlToDoc}
 * parses straight back into editable blocks.
 *
 * What it does leave behind is the editor's own styling: the kit stamps `mly:`-prefixed utility classes onto
 * paragraphs, headings, blockquotes and lists to style the editing surface. They mean nothing outside it, so
 * {@link stripEditorClasses} removes them rather than letting them be stored and shipped.
 */

const EDITOR_CLASS_PREFIX = 'mly:';

/** Tags that are content in their own right, so a document holding one is not blank. */
const EMBEDDED_CONTENT = /<(?:img|hr|table|iframe|video|audio)\b/i;

export const stripEditorClasses = (html: string): string =>
  html.replace(/\sclass="([^"]*)"/g, (_match, value: string) => {
    const kept = value
      .split(/\s+/)
      .filter((token) => token !== '' && !token.startsWith(EDITOR_CLASS_PREFIX));

    return kept.length ? ` class="${kept.join(' ')}"` : '';
  });

/**
 * True for a document the author has left empty.
 *
 * An untouched editor still serialises to `<p></p>`, which `String.trim()`
 * reads as content — and a host that treats a non-empty body as a write
 * then stores it instead of leaving the field empty. Tags that carry their own content are checked first, so
 * a body that is nothing but an uploaded image still counts.
 */
export const isBlankRichTextHtml = (html: string): boolean => {
  if (!html) return true;
  if (EMBEDDED_CONTENT.test(html)) return false;

  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() === '';
};
