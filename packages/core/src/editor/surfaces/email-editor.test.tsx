import type { Editor as TiptapEditor, JSONContent } from '@tiptap/core';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Variables } from '@/editor/nodes/variable/variable';
import { DeleditorProvider } from '@/editor/provider';

import { EmailEditor, type EmailEditorProps } from './email-editor';
import { CONDITIONAL_BLOCK_ERROR, conditionalKeyError } from './render-bridge';
import { type Mounted, mount } from './test-utils';

interface MockEditorProps {
  contentJson: JSONContent;
  onCreate: (editor: TiptapEditor) => void;
  onUpdate: (editor: TiptapEditor) => void;
  editable: boolean;
  extensions: { name: string; options: Record<string, unknown> }[];
  blocks: unknown[];
}

const RENDERED_HTML = '<p>rendered</p>';

let lastEditorProps: MockEditorProps | null = null;

/** Set by the save-gate suite to make the renderer throw the way a malformed document makes it throw. */
let mockRenderFailure: Error | null = null;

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

vi.mock('./render-bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./render-bridge')>()),
  Deleditor: class {
    setTheme() {}

    setVariableFormatter() {}

    setShouldReplaceVariableValues() {}

    render() {
      return mockRenderFailure === null ? Promise.resolve(RENDERED_HTML) : Promise.reject(mockRenderFailure);
    }
  },
}));

const paragraph = (attrs: Record<string, unknown> = {}): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', attrs, content: [{ type: 'text', text: 'Hello' }] }],
});

interface MockEditorOptions {
  json?: JSONContent;
  isEditable?: boolean;
}

const createMockEditor = ({ json = paragraph() }: MockEditorOptions = {}) => {
  let current = json;
  const editor = {
    getJSON: () => current,
    setEditable: vi.fn(),
    isActive: () => false,
    on: vi.fn(),
    off: vi.fn(),
  };

  return { editor: editor as unknown as TiptapEditor, setJson: (next: JSONContent) => (current = next), raw: editor };
};

describe('EmailEditor', () => {
  let onChange: ReturnType<typeof vi.fn>;
  let onValidityChange: ReturnType<typeof vi.fn>;
  let mounted: Mounted | null;

  const props = (overrides: Partial<EmailEditorProps> = {}): EmailEditorProps => ({
    contentJson: null,
    html: '<p>Existing body</p>',
    onChange,
    onValidityChange,
    ...overrides,
  });

  const renderEditor = async (overrides: Partial<EmailEditorProps> = {}) => {
    mounted = await mount(
      <DeleditorProvider uploadImage={vi.fn()}>
        <EmailEditor {...props(overrides)} />
      </DeleditorProvider>
    );
    await act(async () => {});
  };

  const attach = async (options: MockEditorOptions = {}) => {
    const mock = createMockEditor(options);

    await act(async () => {
      lastEditorProps?.onCreate(mock.editor);
    });

    return mock;
  };

  const update = async (mock: ReturnType<typeof createMockEditor>, json?: JSONContent) => {
    if (json) mock.setJson(json);

    await act(async () => {
      lastEditorProps?.onUpdate(mock.editor);
    });
  };

  beforeEach(() => {
    lastEditorProps = null;
    mockRenderFailure = null;
    onChange = vi.fn();
    onValidityChange = vi.fn();
    mounted = null;
  });

  afterEach(async () => {
    await mounted?.unmount();
  });

  describe('seeding', () => {
    it('seeds a legacy html body with its real content instead of an empty document', async () => {
      await renderEditor({ contentJson: null, html: '<p>Existing body</p>' });

      expect(JSON.stringify(lastEditorProps?.contentJson)).toContain('Existing body');
    });

    it('keeps the stored design when the row already carries a document', async () => {
      const stored = paragraph();

      await renderEditor({ contentJson: stored, html: '<p>Something else</p>' });

      expect(lastEditorProps?.contentJson).toEqual(stored);
    });

    it('seeds a copy so the editor cannot mutate the caller\'s document', async () => {
      const stored = paragraph();

      await renderEditor({ contentJson: stored });

      expect(lastEditorProps?.contentJson).not.toBe(stored);
      expect(lastEditorProps?.contentJson).toEqual(stored);
    });

    it('mounts the editor editable by default and read-only when disabled', async () => {
      await renderEditor();
      expect(lastEditorProps?.editable).toBe(true);
      await mounted?.unmount();

      await renderEditor({ disabled: true });
      expect(lastEditorProps?.editable).toBe(false);
    });
  });

  describe('variables', () => {
    const variablesOf = () =>
      lastEditorProps?.extensions.find((extension) => extension.name === 'variable')?.options.variables;

    it('binds the host\'s array to the variable extension', async () => {
      const variables: Variables = [{ name: 'recipient.name' }];

      await renderEditor({ variables });

      expect(variablesOf()).toBe(variables);
    });

    it('binds a function as it is, so live data can be read at suggestion time', async () => {
      const variables: Variables = () => [{ name: 'a' }];

      await renderEditor({ variables });

      expect(variablesOf()).toBe(variables);
    });
  });

  describe('the validity gate', () => {
    it('emits an accepted document and reports it valid', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock);

      expect(onChange).toHaveBeenCalledWith({ json: paragraph(), html: RENDERED_HTML });
      expect(onValidityChange).toHaveBeenLastCalledWith(true, undefined);
    });

    it('reports the body as pending while it renders, then valid', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock);

      const calls = onValidityChange.mock.calls.map(([isValid]) => isValid);

      expect(calls).toEqual([false, true]);
    });

    it('does not emit a body on create when the row already has html', async () => {
      await renderEditor({ html: '<p>Existing body</p>' });
      await attach();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('emits a body on create when the row has none', async () => {
      await renderEditor({ html: '' });
      await attach();

      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('does not emit on create while disabled, and sets the instance read-only', async () => {
      await renderEditor({ html: '', disabled: true });

      const mock = await attach();

      expect(onChange).not.toHaveBeenCalled();
      expect(mock.raw.setEditable).toHaveBeenCalledWith(false, false);
    });

    it('tells the parent the body cannot be saved when a block cannot carry its "Show if" rule', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, {
        type: 'doc',
        content: [{ type: 'spacer', attrs: { showIfKey: 'resume_critique' } }],
      });

      expect(onChange).not.toHaveBeenCalled();
      expect(onValidityChange).toHaveBeenLastCalledWith(false, CONDITIONAL_BLOCK_ERROR);
    });

    it('tells the parent the body cannot be saved when a "Show if" key is not a plain context path', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, paragraph({ showIfKey: 'a}}{{/if}}{{#if b' }));

      expect(onChange).not.toHaveBeenCalled();
      expect(onValidityChange).toHaveBeenLastCalledWith(false, conditionalKeyError('a}}{{/if}}{{#if b'));
    });

    it('accepts a text block carrying a valid "Show if" key', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, paragraph({ showIfKey: 'resume_critique' }));

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onValidityChange).toHaveBeenLastCalledWith(true, undefined);
    });

    it('tells the parent the body cannot be saved when the render fails', async () => {
      mockRenderFailure = new Error('boom');
      await renderEditor();

      const mock = await attach();

      await update(mock);

      expect(onChange).not.toHaveBeenCalled();
      expect(onValidityChange).toHaveBeenLastCalledWith(false, expect.stringContaining('boom'));
    });

    it('reopens the gate once the rejected rule is removed', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, {
        type: 'doc',
        content: [{ type: 'spacer', attrs: { showIfKey: 'resume_critique' } }],
      });
      await update(mock, paragraph());

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onValidityChange).toHaveBeenLastCalledWith(true, undefined);
    });

    it('shows the rejection to the author as an alert', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, paragraph({ showIfKey: 'a b' }));

      expect(mounted?.container.querySelector('[role="alert"]')?.textContent).toBe(
        conditionalKeyError('a b')
      );
    });

    it('reopens the gate when the editor unmounts, so a hidden editor cannot block the parent forever', async () => {
      await renderEditor();

      const mock = await attach();

      await update(mock, paragraph({ showIfKey: 'a b' }));
      expect(onValidityChange).toHaveBeenLastCalledWith(false, expect.any(String));

      await mounted?.unmount();
      mounted = null;

      expect(onValidityChange).toHaveBeenLastCalledWith(true);
    });

    it('drops an emission superseded by a newer edit', async () => {
      await renderEditor();

      const mock = await attach();

      await act(async () => {
        lastEditorProps?.onUpdate(mock.editor);
        mock.setJson(paragraph({ showIfKey: 'a b' }));
        lastEditorProps?.onUpdate(mock.editor);
      });

      expect(onChange).not.toHaveBeenCalled();
      expect(onValidityChange).toHaveBeenLastCalledWith(false, conditionalKeyError('a b'));
    });
  });

  describe('chrome', () => {
    it('renders the label with the required mark, and no mark when optional', async () => {
      await renderEditor({ label: 'Body' });
      expect(mounted?.container.textContent).toContain('Body *');
      await mounted?.unmount();

      await renderEditor({ label: 'Body', isRequired: false });
      expect(mounted?.container.textContent).not.toContain('*');
    });

    it('announces a host error message', async () => {
      await renderEditor({ isError: true, errorMessage: 'Body is required' });

      expect(mounted?.container.querySelector('[role="alert"]')?.textContent).toBe('Body is required');
    });

    it('shows the toolbar once the instance exists, and not while disabled', async () => {
      await renderEditor();
      expect(mounted?.container.querySelector('[data-testid="formatting-toolbar"]')).toBeNull();

      await attach();
      expect(mounted?.container.querySelector('[data-testid="formatting-toolbar"]')).not.toBeNull();

      await mounted?.unmount();
      await renderEditor({ disabled: true });
      await attach();
      expect(mounted?.container.querySelector('[data-testid="formatting-toolbar"]')).toBeNull();
    });
  });

  describe('preview', () => {
    it('renders the live editor document when a preview is requested', async () => {
      const onPreviewReady = vi.fn();

      await renderEditor({ onPreviewReady, previewRequestId: 0 });
      await attach();

      mounted &&
        (await mounted.rerender(
          <DeleditorProvider uploadImage={vi.fn()}>
            <EmailEditor {...props({ onPreviewReady, previewRequestId: 1 })} />
          </DeleditorProvider>
        ));
      await act(async () => {});

      expect(onPreviewReady).toHaveBeenCalledWith(RENDERED_HTML);
    });

    it('falls back to the stored html when the render fails', async () => {
      const onPreviewReady = vi.fn();

      await renderEditor({ onPreviewReady, previewRequestId: 0, html: '<p>stored</p>' });
      await attach();
      mockRenderFailure = new Error('boom');

      mounted &&
        (await mounted.rerender(
          <DeleditorProvider uploadImage={vi.fn()}>
            <EmailEditor {...props({ onPreviewReady, previewRequestId: 1, html: '<p>stored</p>' })} />
          </DeleditorProvider>
        ));
      await act(async () => {});

      expect(onPreviewReady).toHaveBeenCalledWith('<p>stored</p>');
    });
  });

  describe('image upload', () => {
    it('leaves the image blocks stock when the host supplies no uploadImage', async () => {
      mounted = await mount(<EmailEditor {...props()} />);
      await act(async () => {});

      const imageBlock = (lastEditorProps?.blocks as { commands: { title: string; command: unknown }[] }[])[0]
        .commands.find((block) => block.title === 'Image');
      const stock = (await import('@/blocks/image')).image;

      expect(imageBlock?.command).toBe(stock.command);
    });

    it('routes the image blocks through the upload modal when the host supplies uploadImage', async () => {
      await renderEditor();

      const imageBlock = (lastEditorProps?.blocks as { commands: { title: string; command: unknown }[] }[])[0]
        .commands.find((block) => block.title === 'Image');
      const stock = (await import('@/blocks/image')).image;

      expect(imageBlock?.command).not.toBe(stock.command);
    });

    it('opens the modal from the Image block and offers the replacement through renderImageUploadModal', async () => {
      const renderImageUploadModal = vi.fn(() => <div data-testid="custom-modal" />);

      await renderEditor({ renderImageUploadModal });

      const mock = await attach();
      const editor = {
        ...mock.raw,
        chain: () => {
          const chain = { focus: () => chain, deleteRange: () => chain, run: vi.fn() };

          return chain;
        },
      } as unknown as TiptapEditor;

      await act(async () => {
        lastEditorProps?.onCreate(editor);
      });

      const imageBlock = (lastEditorProps?.blocks as {
        commands: { title: string; command: (args: unknown) => void }[];
      }[])[0].commands.find((block) => block.title === 'Image');

      await act(async () => {
        imageBlock?.command({ editor, range: { from: 4, to: 5 } });
      });

      expect(mounted?.container.ownerDocument.querySelector('[data-testid="custom-modal"]')).not.toBeNull();
      expect(renderImageUploadModal).toHaveBeenCalledWith(
        expect.objectContaining({ filesLimit: 10, maxFileSizeMb: 5 })
      );
    });
  });
});
