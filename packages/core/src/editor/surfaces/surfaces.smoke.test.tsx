import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeleditorProvider } from '@/editor/provider';

import { EditorField } from './editor-field';
import { EmailEditor } from './email-editor';
import { type Mounted, mount } from './test-utils';

/**
 * `BubbleMenu` creates its tooltip through `tippy.js`, whose default export does not resolve under vitest's
 * module interop (`tippy is not a function`), so the menu components are stubbed out; the editor behind them is real.
 */
vi.mock('@tiptap/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tiptap/react')>()),
  BubbleMenu: () => null,
}));

/**
 * The other specs mock `Editor`; this one builds the real thing, so a duplicate extension name, a schema
 * the kit cannot satisfy or a block the palette cannot reach shows up as a failure to mount at all.
 */
describe('surfaces against the real editor', () => {
  let mounted: Mounted;

  afterEach(async () => {
    await mounted.unmount();
  });

  const settle = async () => {
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
  };

  it('EmailEditor builds, seeds from html and emits an accepted body', async () => {
    const onChange = vi.fn();
    const onValidityChange = vi.fn();

    mounted = await mount(
      <DeleditorProvider uploadImage={vi.fn()}>
        <EmailEditor
          contentJson={null}
          html=""
          variables={[{ name: 'recipient.name' }]}
          onChange={onChange}
          onValidityChange={onValidityChange}
        />
      </DeleditorProvider>
    );
    await settle();

    expect(mounted.container.querySelector('.ProseMirror')).not.toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].html).toContain('<!DOCTYPE');
    expect(onValidityChange).toHaveBeenLastCalledWith(true, undefined);
  }, 20000);

  it('EditorField builds, shows the seeded text and emits nothing on mount', async () => {
    const onChange = vi.fn();

    mounted = await mount(
      <DeleditorProvider uploadImage={vi.fn()}>
        <EditorField value="<h2>Career fair</h2><p>Bring a CV</p>" onChange={onChange} fileNamePrefix="f" />
      </DeleditorProvider>
    );
    await settle();

    expect(mounted.container.querySelector('.ProseMirror')?.textContent).toContain('Bring a CV');
    expect(onChange).not.toHaveBeenCalled();
  }, 20000);
});
