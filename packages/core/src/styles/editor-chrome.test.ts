// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The editor-chrome rules are plain CSS, written by hand against markup Tiptap
 * and the node views emit. Nothing type-checks them, and a selector that
 * matches nothing fails silently — the author simply never sees the badge, the
 * outline or the placeholder.
 *
 * So: assert each selector is still in the stylesheet, and that it still
 * matches the shape it was written for.
 */
const css = readFileSync(join(__dirname, '_editor.css'), 'utf8');

/** Each case: the selector as written, and markup it must match. */
const CASES: ReadonlyArray<{
  name: string;
  selector: string;
  html: string;
  /** The node the selector should land on, found by this test id. */
  target: string;
}> = [
  {
    name: 'conditional block badge',
    selector: '#mly-editor [data-show-if-key]',
    html: `<div id="mly-editor"><div class="ProseMirror">
             <div data-show-if-key="student.isFinalYear" data-t="hit"><p>x</p></div>
           </div></div>`,
    target: 'hit',
  },
  {
    name: 'editor link colour',
    selector: '#mly-editor .ProseMirror a[href]',
    html: `<div id="mly-editor"><div class="ProseMirror">
             <p><a href="https://example.com" data-t="hit">link</a></p>
           </div></div>`,
    target: 'hit',
  },
  {
    name: 'column outline',
    selector: "#mly-editor [data-type='columns'] [data-type='column']",
    html: `<div id="mly-editor"><div class="ProseMirror">
             <div data-type="columns"><div data-type="column" data-t="hit"><p>x</p></div></div>
           </div></div>`,
    target: 'hit',
  },
  {
    name: 'empty column hint',
    selector:
      "#mly-editor [data-type='column'] > p:not(.is-empty):has(> br.ProseMirror-trailingBreak:only-child)",
    html: `<div id="mly-editor"><div class="ProseMirror">
             <div data-type="column"><p data-t="hit"><br class="ProseMirror-trailingBreak"></p></div>
           </div></div>`,
    target: 'hit',
  },
  {
    name: 'empty button placeholder',
    selector: "#mly-editor [data-type='button'] button:empty:not([role='dialog'] *)",
    html: `<div id="mly-editor"><div class="ProseMirror">
             <div data-type="button"><button data-t="hit"></button></div>
           </div></div>`,
    target: 'hit',
  },
  {
    name: 'number field width',
    selector: "#mly-editor input[type='number'].hide-number-controls",
    html: `<div id="mly-editor">
             <input type="number" class="hide-number-controls" data-t="hit" value="400">
           </div>`,
    target: 'hit',
  },
  {
    name: 'floating menu surface',
    selector: ".tippy-content div[class*='pr-1.5']",
    html: `<div class="tippy-content"><div class="pr-1.5" data-t="hit"><button>B</button></div></div>`,
    target: 'hit',
  },
  {
    name: 'prose field type scale',
    selector: '.mly-prose-field #mly-editor .ProseMirror h1',
    html: `<div class="mly-prose-field"><div id="mly-editor"><div class="ProseMirror">
             <h1 data-t="hit">Heading</h1>
           </div></div></div>`,
    target: 'hit',
  },
];

describe('editor chrome selectors', () => {
  it.each(CASES)('$name is still in the stylesheet', ({ selector }) => {
    // Compared with whitespace collapsed, so reformatting the file is not a failure.
    const flatten = (value: string) => value.replace(/\s+/g, ' ').trim();

    expect(flatten(css)).toContain(flatten(selector));
  });

  it.each(CASES)('$name still matches the markup it targets', ({ selector, html, target }) => {
    document.body.innerHTML = html;

    const expected = document.querySelector(`[data-t="${target}"]`);
    const matched = document.querySelectorAll(selector);

    expect(expected).not.toBeNull();
    expect(Array.from(matched)).toContain(expected);
  });

  it("excludes the button node view's own empty swatch buttons", () => {
    document.body.innerHTML = `<div id="mly-editor"><div class="ProseMirror">
      <div data-type="button">
        <button data-t="label"></button>
        <div role="dialog"><button data-t="swatch"></button></div>
      </div>
    </div></div>`;

    const matched = Array.from(
      document.querySelectorAll("#mly-editor [data-type='button'] button:empty:not([role='dialog'] *)"),
    );

    expect(matched).toContain(document.querySelector('[data-t="label"]'));
    expect(matched).not.toContain(document.querySelector('[data-t="swatch"]'));
  });
});
