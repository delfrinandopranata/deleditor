// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Editor } from '@tiptap/core';
import TiptapImage from '@tiptap/extension-image';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DeleditorKit } from '@/editor/extensions/deleditor-kit';
import { RETAINED_SELECTION_KEY } from '@/editor/extensions/retained-selection';
import { TableBorder } from '@/editor/extensions/table-border';
import { createTableExtensions } from '@/editor/extensions/table';

import { FormattingToolbar, type ToolbarControl } from './index';
import ImageSpacingControl from './image-spacing-control';
import { ToolbarTooltipProvider } from './toolbar-tooltip';
import { addRecentColour, RECENT_COLOURS_LIMIT } from './recent-colours';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let editor: Editor;

beforeAll(() => {
  // jsdom ships no ResizeObserver, which Radix's popper measures with.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  window.localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  editor?.destroy();
  host.remove();
  document.body.innerHTML = '';
});

const createEditor = (content = '<p>Hello world</p>') => {
  const element = document.createElement('div');

  host.append(element);

  // The image node of the kit renders through a React node view, which needs a mounted `EditorContent`.
  editor = new Editor({
    element,
    extensions: [DeleditorKit.configure({ image: false }), TiptapImage, ...createTableExtensions(), TableBorder],
    content,
  });

  return editor;
};

const mount = async (content?: string, disabledControls?: ToolbarControl[]) => {
  createEditor(content);
  await act(async () => root.render(<FormattingToolbar editor={editor} disabledControls={disabledControls} />));
};

/** Mounts with arbitrary props, for the host-configurable option sets. */
const mountWith = async (
  props: Partial<React.ComponentProps<typeof FormattingToolbar>>,
  content?: string,
) => {
  createEditor(content);
  await act(async () => root.render(<FormattingToolbar editor={editor} {...props} />));
};

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const must = (id: string): HTMLElement => {
  const element = byId(id);

  if (!element) throw new Error(`No element with test id ${id}`);

  return element;
};

const click = (id: string) => act(async () => must(id).click());

const select = (from: number, to: number) => act(async () => {
  editor.commands.setTextSelection({ from, to });
});

const typeInto = (input: HTMLElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

const press = (target: Element | Document, key: string) => act(async () => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
});

/** Lets Radix's deferred focus-return (a `setTimeout(0)` on unmount) run. */
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

const textNodes = () => (editor.getJSON().content?.[0]?.content ?? []) as { text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }[];

const textWithMark = (mark: string) => textNodes()
  .filter((node) => node.marks?.some((candidate) => candidate.type === mark))
  .map((node) => node.text)
  .join('|');

const textMarkNames = () => editor.getJSON().content?.[0]?.content?.[0]?.marks?.map((mark) => mark.type) ?? [];

describe('FormattingToolbar', () => {
  it('hides exactly the controls named in disabledControls', async () => {
    await mount(undefined, ['bold', 'fontSize', 'link', 'table']);

    expect(byId('deleditor-toolbar-bold')).toBeNull();
    expect(byId('deleditor-toolbar-font-size')).toBeNull();
    expect(byId('deleditor-toolbar-link')).toBeNull();
    expect(byId('deleditor-toolbar-table')).toBeNull();
    expect(byId('deleditor-toolbar-italic')).not.toBeNull();
    expect(byId('deleditor-toolbar-highlight')).not.toBeNull();
  });

  it('keeps the table border and image spacing controls out of the bar until they apply', async () => {
    await mount();

    expect(byId('deleditor-toolbar-table-border')).toBeNull();
    expect(byId('deleditor-toolbar-image-gap')).toBeNull();
  });

  it('toggles bold on the selection and reflects it as pressed', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-bold');

    expect(textMarkNames()).toContain('bold');
    expect(must('deleditor-toolbar-bold').getAttribute('aria-pressed')).toBe('true');

    await click('deleditor-toolbar-bold');

    expect(textMarkNames()).not.toContain('bold');
  });

  it('clears marks via unsetAllMarks', async () => {
    await mount('<p><strong>Hello</strong> world</p>');
    await select(1, 6);
    await click('deleditor-toolbar-clear-formatting');

    expect(editor.getHTML()).not.toContain('<strong>');
  });
});

describe('font size and line spacing', () => {
  it('applies a font size to the selection and shows the picked size on the trigger', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-font-size');
    await click('deleditor-toolbar-font-size-item-24px');

    expect(editor.getHTML()).toContain('font-size: 24px');
    expect(must('deleditor-toolbar-font-size').textContent).toBe('24');
  });

  it('with no selection, applies a font size to the word at the cursor only and leaves the caret collapsed', async () => {
    await mount();
    await select(3, 3);
    await click('deleditor-toolbar-font-size');
    await click('deleditor-toolbar-font-size-item-30px');

    expect(textWithMark('textStyle')).toBe('Hello');
    expect(editor.getAttributes('textStyle').fontSize).toBe('30px');
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.from).toBe(3);
  });

  it('changes nothing for a font size chosen with the cursor on whitespace', async () => {
    await mount('<p>Hello&nbsp;&nbsp;world</p>');
    await select(7, 7);
    await click('deleditor-toolbar-font-size');
    await click('deleditor-toolbar-font-size-item-30px');

    expect(editor.getHTML()).not.toContain('font-size');
  });

  it('applies a line spacing and clears it again from the Default row', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-line-height');
    await click('deleditor-toolbar-line-height-item-1.5');

    expect(editor.getHTML()).toContain('line-height: 1.5');
    expect(must('deleditor-toolbar-line-height').getAttribute('aria-label')).toBe('Line spacing, currently 1.5');

    await click('deleditor-toolbar-line-height');
    await click('deleditor-toolbar-line-height-item-default');

    expect(editor.getHTML()).not.toContain('line-height');
  });
});

describe('colour controls', () => {
  it('applies a text colour swatch, marks it applied and records it under Recently used', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-colour');
    await click('deleditor-toolbar-colour-panel-swatch-#DC2626');

    expect(editor.getAttributes('textStyle').color).toBe('#DC2626');
    expect(JSON.parse(window.localStorage.getItem('deleditor:recent-colours') ?? '[]')).toEqual(['#DC2626']);

    await click('deleditor-toolbar-colour');

    expect(must('deleditor-toolbar-colour-panel-swatch-#DC2626').getAttribute('aria-current')).toBe('true');
    expect(byId('deleditor-toolbar-colour-panel-recent-#DC2626')).not.toBeNull();
  });

  it('clears the text colour', async () => {
    await mount('<p><span style="color: #DC2626">Hello</span> world</p>');
    await select(1, 6);
    await click('deleditor-toolbar-colour');
    await click('deleditor-toolbar-colour-panel-clear');

    expect(editor.getHTML()).not.toContain('color:');
  });

  it('does not apply a typed hex until blur, and applies it against the captured selection', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-colour');

    const input = must('deleditor-toolbar-colour-panel-hex-input');

    await act(async () => input.focus());
    await typeInto(input, '0f0');

    expect(editor.getHTML()).not.toContain('color:');

    await act(async () => input.blur());

    expect(editor.getAttributes('textStyle').color).toBe('#00FF00');
  });

  it('shows an inline error and applies nothing for an invalid hex', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-colour');

    const input = must('deleditor-toolbar-colour-panel-hex-input');

    await typeInto(input, 'nope');
    await press(input, 'Enter');

    expect(must('deleditor-toolbar-colour-panel-hex-error').textContent).toContain('valid HEX');
    expect(editor.getHTML()).not.toContain('color:');
  });

  it('keeps the selection visible while the hex field has focus, and releases it on blur', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-colour');

    const input = must('deleditor-toolbar-colour-panel-hex-input');

    await act(async () => input.focus());

    expect(RETAINED_SELECTION_KEY.getState(editor.state)).toEqual({ from: 1, to: 6 });

    await act(async () => input.blur());

    expect(RETAINED_SELECTION_KEY.getState(editor.state)).toBeNull();
  });

  it('applies a highlight preset, reflects it as the current colour, and clears it', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-highlight');
    await click('deleditor-toolbar-highlight-panel-preset-Yellow');

    expect(editor.getHTML()).toContain('<mark');
    expect(editor.getAttributes('highlight').color).toBe('#FEF9C3');

    await click('deleditor-toolbar-highlight');
    await click('deleditor-toolbar-highlight-panel-clear');

    expect(editor.getHTML()).not.toContain('<mark');
  });

  it('shares the recent colours between the text colour and highlight pickers', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-colour');
    await click('deleditor-toolbar-colour-panel-swatch-#2563EB');
    await click('deleditor-toolbar-highlight');

    expect(byId('deleditor-toolbar-highlight-panel-recent-#2563EB')).not.toBeNull();
  });
});

describe('recent colours', () => {
  it('keeps newest first, unique, and capped', () => {
    const many = Array.from({ length: RECENT_COLOURS_LIMIT + 2 }, (_, index) => `#00000${index}`);
    const filled = many.reduce<string[]>((list, colour) => addRecentColour(list, colour), []);

    expect(filled).toHaveLength(RECENT_COLOURS_LIMIT);
    expect(filled[0]).toBe(`#00000${RECENT_COLOURS_LIMIT + 1}`);
    expect(addRecentColour(['#AAAAAA', '#BBBBBB'], '#bbbbbb')).toEqual(['#BBBBBB', '#AAAAAA']);
  });
});

describe('menus and strips', () => {
  it('applies a text case row and disables the trigger on an empty selection', async () => {
    await mount();
    await select(3, 3);

    expect(must('deleditor-toolbar-capitalise').hasAttribute('disabled')).toBe(true);

    await select(1, 6);
    await click('deleditor-toolbar-capitalise');
    await click('deleditor-toolbar-capitalise-item-upper');

    expect(editor.getText()).toBe('HELLO world');
  });

  it('aligns from the icon strip and marks the applied button', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-align');
    await click('deleditor-toolbar-align-strip-justify');

    expect(editor.getHTML()).toContain('text-align: justify');

    await click('deleditor-toolbar-align');

    expect(must('deleditor-toolbar-align-strip-justify').getAttribute('aria-checked')).toBe('true');
  });

  it('moves focus along the strip with the arrow keys, wrapping at both ends', async () => {
    await mount();
    await click('deleditor-toolbar-align');

    expect(document.activeElement).toBe(must('deleditor-toolbar-align-strip-left'));

    await press(document.activeElement!, 'ArrowLeft');

    expect(document.activeElement).toBe(must('deleditor-toolbar-align-strip-justify'));

    await press(document.activeElement!, 'ArrowRight');

    expect(document.activeElement).toBe(must('deleditor-toolbar-align-strip-left'));
  });

  it('sets text direction on the block', async () => {
    await mount();
    await click('deleditor-toolbar-direction');
    await click('deleditor-toolbar-direction-strip-rtl');

    expect(editor.getAttributes('paragraph').textDirection).toBe('rtl');
  });

  it('turns a paragraph into a heading from the block type menu, and back', async () => {
    await mount();
    await click('deleditor-toolbar-block-type');
    await click('deleditor-toolbar-block-type-item-h2');

    expect(editor.isActive('heading', { level: 2 })).toBe(true);

    await click('deleditor-toolbar-block-type');
    await click('deleditor-toolbar-block-type-item-paragraph');

    expect(editor.isActive('paragraph')).toBe(true);
  });

  it('navigates the block type menu with the arrow keys and applies the active row on Enter', async () => {
    await mount();
    await click('deleditor-toolbar-block-type');

    const menu = document.querySelector('[role="menu"]')!;

    expect(document.activeElement).toBe(menu);

    await press(menu, 'ArrowDown');
    await press(menu, 'ArrowDown');
    await press(menu, 'Enter');
    await settle();

    expect(editor.isActive('heading', { level: 2 })).toBe(true);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(must('deleditor-toolbar-block-type'));
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    await mount();
    await click('deleditor-toolbar-block-type');
    await press(document, 'Escape');
    await settle();

    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(must('deleditor-toolbar-block-type'));
  });
});

describe('link popover', () => {
  it('applies a link, and underline, to the captured selection on submit', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-link');

    const input = must('deleditor-toolbar-link-input');

    expect(document.activeElement).toBe(input);

    await typeInto(input, 'example.org/a');
    await click('deleditor-toolbar-link-apply');

    expect(editor.getHTML()).toContain('href="example.org/a"');
    expect(textMarkNames()).toEqual(expect.arrayContaining(['link', 'underline']));
    expect(byId('deleditor-toolbar-link-input')).toBeNull();
  });

  it('prefills the existing href and removes the link when the field is submitted empty', async () => {
    await mount('<p><a href="https://example.com">Hello</a> world</p>');
    await select(2, 3);
    await click('deleditor-toolbar-link');

    const input = must('deleditor-toolbar-link-input') as HTMLInputElement;

    expect(input.value).toBe('https://example.com');

    await typeInto(input, '');
    await click('deleditor-toolbar-link-apply');

    expect(editor.getHTML()).not.toContain('<a ');
  });

  it('applies nothing for a script scheme', async () => {
    await mount();
    await select(1, 6);
    await click('deleditor-toolbar-link');
    await typeInto(must('deleditor-toolbar-link-input'), 'javascript:alert(1)');
    await click('deleditor-toolbar-link-apply');

    expect(editor.getHTML()).not.toContain('javascript');
    expect(textMarkNames()).not.toContain('underline');
  });
});

describe('table controls', () => {
  it('inserts a table of the picked size with a header row', async () => {
    await mount();
    await click('deleditor-toolbar-table');
    await click('deleditor-toolbar-table-cell-2-3');

    const table = editor.getJSON().content?.find((node) => node.type === 'table');

    expect(table?.content).toHaveLength(2);
    expect(table?.content?.[0].content).toHaveLength(3);
    expect(table?.content?.[0].content?.[0].type).toBe('tableHeader');
  });

  it('previews the size under the pointer', async () => {
    await mount();
    await click('deleditor-toolbar-table');
    await act(async () => must('deleditor-toolbar-table-cell-4-5').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));

    expect(must('deleditor-toolbar-table-picker-size').textContent).toBe('4 x 5');
  });

  it('offers the border control only inside a table, and keeps its panel open across picks', async () => {
    await mount('<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>');
    await select(3, 3);

    expect(byId('deleditor-toolbar-table-border')).not.toBeNull();

    await click('deleditor-toolbar-table-border');
    await click('deleditor-toolbar-table-border-width-2');

    expect(editor.getAttributes('table').borderWidth).toBe(2);
    expect(byId('deleditor-toolbar-table-border-colour-#111827')).not.toBeNull();

    await click('deleditor-toolbar-table-border-colour-#111827');

    expect(editor.getAttributes('table').borderColor).toBe('#111827');
  });
});

describe('image spacing', () => {
  const withImage = '<img src="https://example.com/a.png">';

  it('is offered only while an image is selected and stores the whole-pixel gap, including 0', async () => {
    await mount(`<p>Hello</p>${withImage}`);

    expect(byId('deleditor-toolbar-image-gap')).toBeNull();

    await act(async () => {
      editor.commands.setNodeSelection(editor.state.doc.firstChild!.nodeSize);
    });

    expect(must('deleditor-toolbar-image-gap').getAttribute('aria-label')).toBe('Image spacing, currently 32 pixels');

    await click('deleditor-toolbar-image-gap');
    await click('deleditor-toolbar-image-gap-item-0');

    expect(editor.getAttributes('image')['data-gap-below']).toBe(0);
    expect(editor.getHTML()).toContain('data-gap-below="0"');
  });

  it('takes its gap choices and default from props', async () => {
    createEditor(withImage);
    await act(async () => editor.commands.setNodeSelection(0));
    await act(async () => root.render(
      <ToolbarTooltipProvider>
        <ImageSpacingControl editor={editor} selectionTick={0} gaps={[4, 12]} defaultGap={12} />
      </ToolbarTooltipProvider>,
    ));

    expect(must('deleditor-toolbar-image-gap').getAttribute('aria-label')).toBe('Image spacing, currently 12 pixels');

    await click('deleditor-toolbar-image-gap');

    expect(byId('deleditor-toolbar-image-gap-item-4')).not.toBeNull();
    expect(byId('deleditor-toolbar-image-gap-item-0')).toBeNull();
  });
});

describe('format painter', () => {
  it('copies bold from the source and applies it to the next completed selection, then releases', async () => {
    await mount('<p><strong>Hello</strong> world</p>');
    await select(1, 3);
    await click('deleditor-toolbar-format-painter');

    expect(must('deleditor-toolbar-format-painter').getAttribute('aria-pressed')).toBe('true');

    await select(8, 12);
    await act(async () => editor.view.dom.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));

    expect(textWithMark('bold')).toBe('Hello|orld');
    expect(must('deleditor-toolbar-format-painter').getAttribute('aria-pressed')).toBe('false');
  });

  it('cancels on Escape without applying anything', async () => {
    await mount('<p><strong>Hello</strong> world</p>');
    await select(1, 3);
    await click('deleditor-toolbar-format-painter');
    await press(document, 'Escape');
    await select(8, 12);
    await act(async () => editor.view.dom.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));

    expect(textWithMark('bold')).toBe('Hello');
    expect(must('deleditor-toolbar-format-painter').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('panels', () => {
  it('portals the panel to document.body, capped to the viewport, and does not mark it as a bubble panel', async () => {
    await mount();
    await click('deleditor-toolbar-font-size');

    const panel = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper] > *')!;

    expect(host.contains(panel)).toBe(false);
    expect(panel.style.maxHeight).toBe('var(--radix-popover-content-available-height)');
    expect(panel.hasAttribute('data-bubble-panel')).toBe(false);
  });

  it('marks a panel opened from inside the bubble as the bubble\'s own, and replays a press when a field is pressed', async () => {
    createEditor();

    const bubbleHost = document.createElement('div');
    const bubble = document.createElement('div');

    bubbleHost.className = 'tippy-content';
    bubbleHost.append(bubble);
    document.body.append(bubbleHost);

    const bubbleRoot = createRoot(bubble);
    let pressedBubble = 0;

    bubble.addEventListener('mousedown', () => { pressedBubble += 1; });
    await act(async () => bubbleRoot.render(<FormattingToolbar editor={editor} disabledControls={['table']} />));
    await click('deleditor-toolbar-link');

    expect(document.querySelector('[data-bubble-panel]')).not.toBeNull();

    await act(async () => must('deleditor-toolbar-link-input').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));

    expect(pressedBubble).toBe(1);

    act(() => bubbleRoot.unmount());
  });

  it('keeps the mouse-focus guard on triggers and panel options', async () => {
    await mount();
    await click('deleditor-toolbar-font-size');

    const press1 = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    must('deleditor-toolbar-font-size').dispatchEvent(press1);

    const press2 = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    must('deleditor-toolbar-font-size-item-14px').dispatchEvent(press2);

    expect(press1.defaultPrevented).toBe(true);
    expect(press2.defaultPrevented).toBe(true);
  });

  it('shows a static tooltip on focus, additive to the aria-label', async () => {
    await mount();
    await act(async () => must('deleditor-toolbar-bold').focus());

    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Bold');
    expect(must('deleditor-toolbar-bold').getAttribute('aria-label')).toBe('Bold');
  });
});

/**
 * These option sets reach their controls only through `FormattingToolbar`'s own
 * props. They were briefly unreachable: the controls accepted them, but the
 * toolbar had no props to pass them through, so a host could not change either.
 */
describe('host-configurable option sets', () => {
  it('offers the text colour swatches the host supplies', async () => {
    await mountWith({ textColorSwatches: [{ name: 'Fuchsia', color: '#FF00FF' }] });
    await click('deleditor-toolbar-colour');

    expect(byId('deleditor-toolbar-colour-panel-swatch-#FF00FF')).not.toBeNull();
    expect(byId('deleditor-toolbar-colour-panel-swatch-#DC2626')).toBeNull();
  });

  it('offers the highlight presets and swatches the host supplies', async () => {
    await mountWith({
      highlightPresets: [{ name: 'Chartreuse', color: '#7FFF00' }],
      highlightSwatches: [{ name: 'Fuchsia', color: '#FF00FF' }],
    });
    await select(1, 6);
    await click('deleditor-toolbar-highlight');

    expect(byId('deleditor-toolbar-highlight-panel-preset-Chartreuse')).not.toBeNull();
    expect(byId('deleditor-toolbar-highlight-panel-preset-Yellow')).toBeNull();
    expect(byId('deleditor-toolbar-highlight-panel-swatch-#FF00FF')).not.toBeNull();
  });

  it('offers image gaps no default list contains', async () => {
    await mountWith(
      { imageGaps: [0, 12, 24], defaultImageGap: 12 },
      '<p>Hello</p><img src="https://example.com/a.png">',
    );
    await act(async () => {
      editor.commands.setNodeSelection(editor.state.doc.firstChild!.nodeSize);
    });
    await mountWith(
      { imageGaps: [0, 12, 24], defaultImageGap: 12 },
      '<p>Hello</p><img src="https://example.com/a.png">',
    );
    await act(async () => {
      editor.commands.setNodeSelection(editor.state.doc.firstChild!.nodeSize);
    });
    await click('deleditor-toolbar-image-gap');

    expect(byId('deleditor-toolbar-image-gap-item-24')).not.toBeNull();
    expect(byId('deleditor-toolbar-image-gap-item-32')).toBeNull();
  });
});
