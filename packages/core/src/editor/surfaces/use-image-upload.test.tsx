import type { Editor } from '@tiptap/core';
import { act, type MutableRefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DeleditorProvider, type DeleditorContextType } from '@/editor/provider';

import { ImageUploadTarget } from './image-upload-blocks';
import { type Mounted, mount } from './test-utils';
import { type ImageUpload, type UseImageUploadOptions, useImageUpload } from './use-image-upload';

const mockMeasureImage = vi.fn();

vi.mock('./image-measure', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./image-measure')>()),
  measureImage: (src: string) => mockMeasureImage(src),
}));

const UPLOADED_SRC = 'https://cdn.example.com/uploaded.png';
const IMAGE_SIZE_LIMIT_BYTES = 5 * 1024 * 1024;

interface MockChainCalls {
  insertContent: ReturnType<typeof vi.fn>;
  deleteRange: ReturnType<typeof vi.fn>;
  updateAttributes: ReturnType<typeof vi.fn>;
}

/** Stands in for the Tiptap instance the hook keeps a ref to, recording the chain an upload builds. */
const createMockEditor = (activeNodeType: string | null) => {
  const calls: MockChainCalls = {
    insertContent: vi.fn(),
    deleteRange: vi.fn(),
    updateAttributes: vi.fn(),
  };
  const chain = {
    focus: () => chain,
    deleteRange: (range: unknown) => {
      calls.deleteRange(range);

      return chain;
    },
    insertContent: (nodes: unknown) => {
      calls.insertContent(nodes);

      return chain;
    },
    updateAttributes: (type: string, attrs: unknown) => {
      calls.updateAttributes(type, attrs);

      return chain;
    },
    run: vi.fn(),
  };
  const editor = {
    isDestroyed: false,
    isActive: (type: string) => type === activeNodeType,
    chain: () => chain,
  } as unknown as Editor;

  return { editor, calls };
};

let latest: ImageUpload;
let editorRef: MutableRefObject<Editor | null>;

const Harness = (options: Partial<UseImageUploadOptions>) => {
  latest = useImageUpload({ editorRef, fileNamePrefix: 'email-image', ...options });

  return null;
};

const pngFile = (name = 'poster.png') => new File(['image-bytes'], name, { type: 'image/png' });

describe('useImageUpload', () => {
  let uploadImage: ReturnType<typeof vi.fn>;
  let notify: ReturnType<typeof vi.fn>;
  let mounted: Mounted;

  const mountHook = async (
    context: Partial<DeleditorContextType> = {},
    options: Partial<UseImageUploadOptions> = {}
  ) => {
    mounted = await mount(
      <DeleditorProvider uploadImage={uploadImage} notify={notify} {...context}>
        <Harness {...options} />
      </DeleditorProvider>
    );
  };

  const attach = (activeNodeType: string | null) => {
    const mock = createMockEditor(activeNodeType);

    editorRef.current = mock.editor;

    return mock;
  };

  const uploadThroughModal = async (files: File[]) => {
    await act(async () => {
      await latest.handleModalUpload(files);
    });
  };

  const request = async (target: ImageUploadTarget, range = { from: 4, to: 4 }) => {
    await act(async () => {
      latest.requestImageUpload({ target, range });
    });
  };

  beforeEach(() => {
    editorRef = { current: null };
    uploadImage = vi.fn().mockResolvedValue(UPLOADED_SRC);
    notify = vi.fn();
    mockMeasureImage.mockReset();
    mockMeasureImage.mockResolvedValue({ width: 1286, height: 764 });
  });

  afterEach(async () => {
    await mounted.unmount();
  });

  describe('the host contract', () => {
    it('is off when the host supplies no uploadImage', async () => {
      await mountHook({ uploadImage: undefined });

      expect(latest.isEnabled).toBe(false);
      expect(latest.onImageUpload).toBeUndefined();
    });

    it('applies the default limits where the host leaves them unset', async () => {
      await mountHook();

      expect(latest.limits).toEqual({
        maxFileSizeMb: 5,
        maxFiles: 10,
        acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
        maxWidthPx: 600,
      });
    });

    it('lets a host override one limit and keep the rest', async () => {
      await mountHook({ imageUpload: { maxFileSizeMb: 1 } });

      expect(latest.limits.maxFileSizeMb).toBe(1);
      expect(latest.limits.maxFiles).toBe(10);
    });

    it('reads the host\'s latest uploadImage through the stable callback the editor captured once', async () => {
      await mountHook();

      const captured = latest.onImageUpload!;
      const next = vi.fn().mockResolvedValue('https://cdn.example.com/next.png');

      await mounted.rerender(
        <DeleditorProvider uploadImage={next} notify={notify}>
          <Harness />
        </DeleditorProvider>
      );

      await expect(captured(new Blob(['b'], { type: 'image/png' }))).resolves.toBe(
        'https://cdn.example.com/next.png'
      );
      expect(uploadImage).not.toHaveBeenCalled();
    });
  });

  describe('the drag and paste path', () => {
    it('names the blob from its MIME type', async () => {
      await mountHook();

      const src = await latest.onImageUpload!(new Blob(['bytes'], { type: 'image/webp' }));
      const uploaded = uploadImage.mock.calls[0][0] as File;

      expect(src).toBe(UPLOADED_SRC);
      expect(uploaded.name).toMatch(/^email-image-\d+\.webp$/);
      expect(uploaded.type).toBe('image/webp');
    });

    it('refuses an image over the ceiling without calling the host, and notifies', async () => {
      await mountHook();

      const oversized = new Blob([new Uint8Array(IMAGE_SIZE_LIMIT_BYTES + 1)], { type: 'image/png' });

      await expect(latest.onImageUpload!(oversized)).rejects.toThrow('smaller than 5 MB');
      expect(notify).toHaveBeenCalledWith({
        message: 'The image must be smaller than 5 MB.',
        level: 'error',
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('accepts an image at the ceiling', async () => {
      await mountHook();

      const atLimit = new Blob([new Uint8Array(IMAGE_SIZE_LIMIT_BYTES)], { type: 'image/png' });

      await expect(latest.onImageUpload!(atLimit)).resolves.toBe(UPLOADED_SRC);
    });

    it('refuses a file that is not an accepted image, naming the accepted list', async () => {
      await mountHook();

      await expect(
        latest.onImageUpload!(new Blob(['%PDF'], { type: 'application/pdf' }))
      ).rejects.toThrow('Unsupported image type. Use JPG, PNG, GIF or WebP.');
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('names the host\'s own list in the refusal', async () => {
      await mountHook({ imageUpload: { acceptedMimeTypes: ['image/png'] } });

      await expect(
        latest.onImageUpload!(new Blob(['x'], { type: 'image/gif' }))
      ).rejects.toThrow('Unsupported image type. Use PNG.');
    });

    it('rethrows the host\'s own failure untouched and does not notify, because the host presented it', async () => {
      const failure = new Error('Network is down.');

      uploadImage.mockRejectedValue(failure);
      await mountHook();

      await expect(latest.onImageUpload!(new Blob(['x'], { type: 'image/png' }))).rejects.toBe(failure);
      expect(notify).not.toHaveBeenCalled();
    });

    it('treats an empty url as a failure and notifies', async () => {
      uploadImage.mockResolvedValue('');
      await mountHook();

      await expect(latest.onImageUpload!(new Blob(['x'], { type: 'image/png' }))).rejects.toThrow(
        'could not be uploaded'
      );
      expect(notify).toHaveBeenCalledWith({
        message: 'The image could not be uploaded. Please try again.',
        level: 'error',
      });
    });

    it('does not throw when the host supplies no notify', async () => {
      await mountHook({ notify: undefined });

      await expect(
        latest.onImageUpload!(new Blob(['%PDF'], { type: 'application/pdf' }))
      ).rejects.toThrow('Unsupported image type');
    });
  });

  describe('insert versus replace', () => {
    it('opens the modal with the ten-file limit', async () => {
      await mountHook();
      attach(null);
      await request(ImageUploadTarget.Image);

      expect(latest.isModalOpen).toBe(true);
      expect(latest.modalFilesLimit).toBe(10);
    });

    it('limits a Logo to one file', async () => {
      await mountHook();
      attach(null);
      await request(ImageUploadTarget.Logo);

      expect(latest.modalFilesLimit).toBe(1);
    });

    it('inserts the image at the requested range, no wider than maxWidthPx, and closes', async () => {
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image, { from: 7, to: 7 });
      await uploadThroughModal([pngFile()]);

      expect(calls.deleteRange).toHaveBeenCalledWith({ from: 7, to: 7 });
      expect(calls.insertContent).toHaveBeenCalledWith([
        {
          type: 'image',
          attrs: { src: UPLOADED_SRC, width: '600', height: '356', aspectRatio: 1286 / 764 },
        },
      ]);
      expect(calls.updateAttributes).not.toHaveBeenCalled();
      expect(latest.isModalOpen).toBe(false);
    });

    it('honours the host\'s maxWidthPx', async () => {
      await mountHook({ imageUpload: { maxWidthPx: 300 } });

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).toHaveBeenCalledWith([
        { type: 'image', attrs: expect.objectContaining({ width: '300' }) },
      ]);
    });

    it('keeps a small picture at its natural size', async () => {
      mockMeasureImage.mockResolvedValue({ width: 300, height: 100 });
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).toHaveBeenCalledWith([
        { type: 'image', attrs: expect.objectContaining({ width: '300', height: '100' }) },
      ]);
    });

    it('inserts a Logo as an image node at a usable width, keeping its proportions', async () => {
      mockMeasureImage.mockResolvedValue({ width: 386, height: 215 });
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Logo);
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).toHaveBeenCalledWith([
        { type: 'image', attrs: expect.objectContaining({ width: '160', height: '89' }) },
      ]);
    });

    it('inserts an inline image sized to its proportions, with numeric attrs', async () => {
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.InlineImage);
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).toHaveBeenCalledWith([
        {
          type: 'inlineImage',
          attrs: expect.objectContaining({ src: UPLOADED_SRC, width: 120, height: 71 }),
        },
      ]);
    });

    it('inserts the picture unsized when the surface asks for it', async () => {
      await mountHook({}, { isSizedOnInsert: false });

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await uploadThroughModal([pngFile()]);

      expect(mockMeasureImage).not.toHaveBeenCalled();
      expect(calls.insertContent).toHaveBeenCalledWith([{ type: 'image', attrs: { src: UPLOADED_SRC } }]);
    });

    it('inserts one image per file, in the order chosen', async () => {
      uploadImage
        .mockResolvedValueOnce('https://cdn.example.com/a.png')
        .mockResolvedValueOnce('https://cdn.example.com/b.png');
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.InlineImage);
      await uploadThroughModal([pngFile('a.png'), pngFile('b.png')]);

      const inserted = calls.insertContent.mock.calls[0][0] as { attrs: { src: string } }[];

      expect(inserted.map((node) => node.attrs.src)).toEqual([
        'https://cdn.example.com/a.png',
        'https://cdn.example.com/b.png',
      ]);
      expect(calls.insertContent).toHaveBeenCalledTimes(1);
    });

    it('still inserts the files that uploaded when one of them fails', async () => {
      uploadImage
        .mockResolvedValueOnce('https://cdn.example.com/a.png')
        .mockRejectedValueOnce(new Error('Network is down.'))
        .mockResolvedValueOnce('https://cdn.example.com/c.png');
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await uploadThroughModal([pngFile('a.png'), pngFile('b.png'), pngFile('c.png')]);

      const inserted = calls.insertContent.mock.calls[0][0] as { attrs: { src: string } }[];

      expect(inserted.map((node) => node.attrs.src)).toEqual([
        'https://cdn.example.com/a.png',
        'https://cdn.example.com/c.png',
      ]);
    });

    it('keeps the modal open and inserts nothing when every file fails', async () => {
      uploadImage.mockRejectedValue(new Error('Network is down.'));
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).not.toHaveBeenCalled();
      expect(latest.isModalOpen).toBe(true);
    });

    it('does nothing when the modal hands back no file', async () => {
      await mountHook();
      attach(null);
      await request(ImageUploadTarget.Image);
      await uploadThroughModal([]);

      expect(uploadImage).not.toHaveBeenCalled();
      expect(latest.isModalOpen).toBe(true);
    });

    it('inserts nothing into an editor destroyed while the files were in flight', async () => {
      await mountHook();

      const { editor, calls } = attach(null);

      await request(ImageUploadTarget.Image);
      uploadImage.mockImplementation(async () => {
        (editor as unknown as { isDestroyed: boolean }).isDestroyed = true;

        return UPLOADED_SRC;
      });
      await uploadThroughModal([pngFile()]);

      expect(calls.insertContent).not.toHaveBeenCalled();
    });

    it('forgets the pending insert when the author cancels', async () => {
      await mountHook();

      const { calls } = attach(null);

      await request(ImageUploadTarget.Image);
      await act(async () => {
        latest.closeModal();
      });
      await uploadThroughModal([pngFile()]);

      expect(latest.isModalOpen).toBe(false);
      expect(calls.insertContent).not.toHaveBeenCalled();
    });
  });

  describe('the drop-zone click interception', () => {
    let frame: HTMLDivElement;

    const clickEvent = (target: Element) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });

      Object.defineProperty(event, 'target', { value: target });

      return event as unknown as Parameters<ImageUpload['handleEditorContainerClick']>[0];
    };

    beforeEach(() => {
      frame = document.createElement('div');
      frame.innerHTML = `
        <div class="mly-image-drop-zone" id="empty"><input type="file" id="empty-input" /></div>
        <div class="mly-image-drop-zone" id="filled"></div>
        <p id="plain"></p>`;
    });

    const click = async (selector: string) => {
      await act(async () => {
        latest.handleEditorContainerClick(clickEvent(frame.querySelector(selector)!));
      });
    };

    it('opens the modal when the drop zone still carries a file input and an image node is active', async () => {
      await mountHook();
      attach('image');
      await click('#empty-input');

      expect(latest.isModalOpen).toBe(true);
      expect(latest.modalFilesLimit).toBe(1);
    });

    it('replaces the src of the clicked node without deleting a range', async () => {
      await mountHook();

      const { calls } = attach('image');

      await click('#empty-input');
      await uploadThroughModal([pngFile()]);

      expect(calls.updateAttributes).toHaveBeenCalledWith('image', { src: UPLOADED_SRC });
      expect(calls.deleteRange).not.toHaveBeenCalled();
      expect(calls.insertContent).not.toHaveBeenCalled();
      expect(latest.isModalOpen).toBe(false);
    });

    it('leaves a click alone when the drop zone has no file input left', async () => {
      await mountHook();
      attach('image');
      await click('#filled');

      expect(latest.isModalOpen).toBe(false);
    });

    it('leaves a click alone when it lands outside a drop zone', async () => {
      await mountHook();
      attach('image');
      await click('#plain');

      expect(latest.isModalOpen).toBe(false);
    });

    it('leaves a click alone when no image, logo or inline image node is active', async () => {
      await mountHook();
      attach('paragraph');
      await click('#empty-input');

      expect(latest.isModalOpen).toBe(false);
    });

    it('offers no modal on a read-only field', async () => {
      await mountHook({}, { isDisabled: true });
      attach('image');
      await click('#empty-input');

      expect(latest.isModalOpen).toBe(false);
    });

    it('offers no modal when the host supplies no uploadImage', async () => {
      await mountHook({ uploadImage: undefined });
      attach('image');
      await click('#empty-input');

      expect(latest.isModalOpen).toBe(false);
    });
  });
});
