import type { Editor as TiptapEditor, JSONContent } from '@tiptap/core';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DeleditorProvider } from '@/editor/provider';

import { EditorField, type EditorFieldProps } from './editor-field';
import { type Mounted, mount } from './test-utils';

interface MockEditorProps {
  contentJson: JSONContent;
  onCreate: (editor: TiptapEditor) => void;
  onUpdate: (editor: TiptapEditor) => void;
  editable: boolean;
  config: { hasMenuBar: boolean; hideContextMenu: boolean };
  extensions: { name: string; options: Record<string, unknown> }[];
  blocks: { commands: { title: string }[] }[];
}

let lastEditorProps: MockEditorProps | null = null;

vi.mock('@/editor/index', () => ({
  Editor: (props: MockEditorProps) => {
    lastEditorProps = props;

    return <div data-testid="core-editor" />;
  },
}));

vi.mock('@/editor/components/toolbar', () => ({
  FormattingToolbar: () => <div data-testid="formatting-toolbar" />,
}));

vi.mock('./table-overlay/table-overlay', () => ({ TableOverlay: () => null }));

const createMockEditor = (html: string) => {
  const raw = {
    getHTML: () => html,
    setEditable: vi.fn(),
    isActive: () => false,
    on: vi.fn(),
    off: vi.fn(),
  };

  return { editor: raw as unknown as TiptapEditor, raw, setHtml: (next: string) => (html = next) };
};

describe('EditorField', () => {
  let onChange: ReturnType<typeof vi.fn>;
  let mounted: Mounted | null;

  const renderField = async (overrides: Partial<EditorFieldProps> = {}) => {
    mounted = await mount(
      <DeleditorProvider uploadImage={vi.fn()}>
        <EditorField value="<p>Hello</p>" onChange={onChange} fileNamePrefix="field-image" {...overrides} />
      </DeleditorProvider>
    );
    await act(async () => {});
  };

  const attach = async (html = '<p>Hello</p>') => {
    const mock = createMockEditor(html);

    await act(async () => {
      lastEditorProps?.onCreate(mock.editor);
    });

    return mock;
  };

  beforeEach(() => {
    lastEditorProps = null;
    onChange = vi.fn();
    mounted = null;
  });

  afterEach(async () => {
    await mounted?.unmount();
  });

  describe('seeding and emitting', () => {
    it('seeds the editor once from value', async () => {
      await renderField({ value: '<p>Career fair</p>' });

      expect(JSON.stringify(lastEditorProps?.contentJson)).toContain('Career fair');
    });

    it('does not reseed when value changes after mount', async () => {
      await renderField({ value: '<p>First</p>' });

      const seeded = lastEditorProps?.contentJson;

      await mounted?.rerender(
        <DeleditorProvider uploadImage={vi.fn()}>
          <EditorField value="<p>Second</p>" onChange={onChange} fileNamePrefix="field-image" />
        </DeleditorProvider>
      );

      expect(lastEditorProps?.contentJson).toBe(seeded);
    });

    it('emits the document as HTML with the editor\'s own classes stripped', async () => {
      await renderField();

      const mock = await attach();

      mock.setHtml('<p class="mly:relative">Hello <a href="example.org">link</a></p>');

      await act(async () => {
        lastEditorProps?.onUpdate(mock.editor);
      });

      expect(onChange).toHaveBeenCalledTimes(1);

      const html = onChange.mock.calls[0][0] as string;

      expect(html).not.toContain('mly:');
      expect(html).toContain('href="https://example.org"');
    });

    it('emits an empty string for a document the author left untouched', async () => {
      await renderField({ value: '' });

      const mock = await attach('<p></p>');

      await act(async () => {
        lastEditorProps?.onUpdate(mock.editor);
      });

      expect(onChange).toHaveBeenCalledWith('');
    });

    it('does not count an image-only document as blank', async () => {
      await renderField();

      const mock = await attach('<img src="https://cdn.example.com/a.png">');

      await act(async () => {
        lastEditorProps?.onUpdate(mock.editor);
      });

      expect(onChange).toHaveBeenCalledWith('<img src="https://cdn.example.com/a.png">');
    });

    it('emits nothing when the editor is created', async () => {
      await renderField();
      await attach();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('reports the seeded document once, without emitting a change', async () => {
      const onSeeded = vi.fn();

      await renderField({ onSeeded });
      await attach('<p class="mly:relative">Hello</p>');

      expect(onSeeded).toHaveBeenCalledTimes(1);
      expect(onSeeded).toHaveBeenCalledWith('<p>Hello</p>');
      expect(onChange).not.toHaveBeenCalled();
    });

    it('does not report again when a later editor instance arrives', async () => {
      const onSeeded = vi.fn();

      await renderField({ onSeeded });
      await attach();
      await attach('<p>Edited</p>');

      expect(onSeeded).toHaveBeenCalledTimes(1);
    });
  });

  describe('disabled', () => {
    it('mounts the editor read-only and shows no toolbar', async () => {
      await renderField({ isDisabled: true });

      const mock = await attach();

      expect(lastEditorProps?.editable).toBe(false);
      expect(mock.raw.setEditable).toHaveBeenCalledWith(false, false);
      expect(mounted?.container.querySelector('[data-testid="formatting-toolbar"]')).toBeNull();
    });

    it('shows the toolbar and keeps the editor editable while unlocked', async () => {
      await renderField();

      const mock = await attach();

      expect(mock.raw.setEditable).toHaveBeenCalledWith(true, false);
      expect(mounted?.container.querySelector('[data-testid="formatting-toolbar"]')).not.toBeNull();
    });

    it('applies a disabled flip after the instance exists, reporting no change', async () => {
      await renderField();

      const mock = await attach();

      await mounted?.rerender(
        <DeleditorProvider uploadImage={vi.fn()}>
          <EditorField value="<p>Hello</p>" onChange={onChange} fileNamePrefix="p" isDisabled />
        </DeleditorProvider>
      );

      expect(mock.raw.setEditable).toHaveBeenLastCalledWith(false, false);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('applies the current state to an editor that arrives after the flip', async () => {
      await renderField();
      await mounted?.rerender(
        <DeleditorProvider uploadImage={vi.fn()}>
          <EditorField value="<p>Hello</p>" onChange={onChange} fileNamePrefix="p" isDisabled />
        </DeleditorProvider>
      );

      const mock = await attach();

      expect(mock.raw.setEditable).toHaveBeenCalledWith(false, false);
    });
  });

  describe('chrome', () => {
    it('renders the label, the sub-label and the required mark', async () => {
      await renderField({ label: 'Description', subLabel: 'Shown on the page', isRequired: true });

      expect(mounted?.container.textContent).toContain('Description *');
      expect(mounted?.container.textContent).toContain('Shown on the page');
    });

    it('leaves the required mark off an optional field', async () => {
      await renderField({ label: 'Description' });

      expect(mounted?.container.textContent).not.toContain('*');
    });

    it('names the editor group by its label', async () => {
      await renderField({ label: 'Description' });

      const group = mounted?.container.querySelector('[role="group"]');
      const labelledBy = group?.getAttribute('aria-labelledby');

      expect(document.getElementById(labelledBy ?? '')?.textContent).toContain('Description');
    });

    it('announces an error message, and renders no error row without one', async () => {
      await renderField({ errorMessage: 'Description is required' });
      expect(mounted?.container.querySelector('[role="alert"]')?.textContent).toBe('Description is required');
      await mounted?.unmount();

      await renderField();
      expect(mounted?.container.querySelector('[role="alert"]')).toBeNull();
    });

    it('forwards the height cap to the frame, which stays overflow-visible', async () => {
      await renderField({ editorContainerClassName: 'mly:max-h-[420px]' });

      const frame = mounted?.container.querySelector('[role="group"]');

      expect(frame?.className).toContain('mly:max-h-[420px]');
      expect(frame?.className).toContain('mly:overflow-visible');
    });

    it('focuses the editable node when the label is clicked', async () => {
      await renderField({ label: 'Description' });

      const frame = mounted?.container.querySelector('[role="group"]') as HTMLElement;
      const editable = frame.appendChild(document.createElement('div'));

      editable.setAttribute('contenteditable', 'true');
      editable.tabIndex = 0;

      await act(async () => {
        (mounted?.container.querySelector('[role="presentation"]') as HTMLElement).click();
      });

      expect(document.activeElement).toBe(editable);
    });
  });

  describe('the editor it builds', () => {
    it('switches off the editor\'s own menu bar and context menu', async () => {
      await renderField();

      expect(lastEditorProps?.config).toMatchObject({ hasMenuBar: false, hideContextMenu: true });
    });

    it('offers a prose palette with no email layout blocks', async () => {
      await renderField();

      const titles = (lastEditorProps?.blocks ?? []).flatMap((group) => group.commands.map((c) => c.title));

      expect(titles).toEqual(
        expect.arrayContaining(['Text', 'Heading 1', 'Bullet List', 'Image', 'Table', 'Divider'])
      );
      expect(titles.some((title) => ['Button', 'Logo', 'Spacer', 'Section', 'Footer'].includes(title))).toBe(false);
    });

    it('leaves the email-layout nodes out of the kit, and registers images with no width cap', async () => {
      await renderField();

      const kit = lastEditorProps?.extensions.find((extension) => extension.name === 'deleditor-kit');

      expect(kit?.options).toMatchObject({
        button: false,
        logo: false,
        section: false,
        spacer: false,
        imageSizing: { maxWidth: Infinity },
      });
    });

    it('replaces the default placeholder with the field\'s own and names the heading level', async () => {
      await renderField({ placeholder: 'Describe the event' });

      const placeholder = lastEditorProps?.extensions.find((extension) => extension.name === 'placeholder');
      const resolve = placeholder?.options.placeholder as (props: { node: unknown }) => string;

      expect(resolve({ node: { type: { name: 'paragraph' }, attrs: {} } })).toBe('Describe the event');
      expect(resolve({ node: { type: { name: 'heading' }, attrs: { level: 2 } } })).toBe('Heading 2');
    });
  });
});
