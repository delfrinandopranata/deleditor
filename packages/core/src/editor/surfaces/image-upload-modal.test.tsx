import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ImageUploadModal } from './image-upload-modal';
import { type Mounted, mount } from './test-utils';

const png = (name: string) => new File(['x'], name, { type: 'image/png' });

describe('ImageUploadModal', () => {
  let mounted: Mounted;

  afterEach(async () => {
    await mounted.unmount();
  });

  const renderModal = async (overrides: Partial<React.ComponentProps<typeof ImageUploadModal>> = {}) => {
    const onClose = vi.fn();
    const onUpload = vi.fn().mockResolvedValue(undefined);

    mounted = await mount(
      <ImageUploadModal
        onClose={onClose}
        onUpload={onUpload}
        filesLimit={3}
        acceptedMimeTypes={['image/png', 'image/jpeg']}
        maxFileSizeMb={5}
        {...overrides}
      />
    );

    return { onClose, onUpload };
  };

  const query = <T extends Element>(selector: string) => document.body.querySelector<T>(selector);

  const choose = async (files: File[]) => {
    const input = query<HTMLInputElement>('[data-testid="image-upload-input"]')!;

    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  it('is a labelled modal dialog, rendered outside the editor tree', async () => {
    await renderModal();

    const dialog = query('[role="dialog"]');

    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('Add image');
    expect(mounted.container.contains(dialog)).toBe(false);
  });

  it('lists what it accepts and the size ceiling', async () => {
    await renderModal();

    expect(query<HTMLInputElement>('[data-testid="image-upload-input"]')?.accept).toBe('image/png,image/jpeg');
    expect(document.body.textContent).toContain('Up to 5 MB each, 3 at most');
  });

  it('takes one file when the limit is one', async () => {
    await renderModal({ filesLimit: 1 });

    expect(query<HTMLInputElement>('[data-testid="image-upload-input"]')?.multiple).toBe(false);
    expect(document.body.textContent).not.toContain('at most');
  });

  it('keeps the submit disabled until a file is chosen, then uploads exactly the files chosen', async () => {
    const { onUpload } = await renderModal();
    const submit = query<HTMLButtonElement>('[data-testid="image-upload-submit"]')!;

    expect(submit.disabled).toBe(true);

    await choose([png('a.png'), png('b.png')]);
    expect(submit.disabled).toBe(false);

    await act(async () => submit.click());

    expect(onUpload).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.png' }), expect.objectContaining({ name: 'b.png' })]);
  });

  it('truncates a choice to the file limit', async () => {
    const { onUpload } = await renderModal({ filesLimit: 2 });

    await choose([png('a.png'), png('b.png'), png('c.png')]);
    await act(async () => query<HTMLButtonElement>('[data-testid="image-upload-submit"]')!.click());

    expect((onUpload.mock.calls[0][0] as File[]).map((file) => file.name)).toEqual(['a.png', 'b.png']);
  });

  it('closes on Cancel and on Escape', async () => {
    const { onClose } = await renderModal();

    await act(async () => query<HTMLButtonElement>('[data-testid="image-upload-cancel"]')!.click());
    await act(async () => {
      query('[role="dialog"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
