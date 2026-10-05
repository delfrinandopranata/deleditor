import type { Editor, JSONContent } from '@tiptap/core';
import {
  type MouseEvent,
  type MutableRefObject,
  useCallback,
  useRef,
  useState,
} from 'react';

import {
  DEFAULT_IMAGE_UPLOAD_LIMITS,
  type ImageUploadLimits,
  useDeleditorContext,
} from '@/editor/provider';
import { DEFAULT_IMAGE_MAX_WIDTH_PX } from '@/editor/utils/image-sizing';

import {
  type ImageUploadRequest,
  ImageUploadTarget,
  type RequestImageUpload,
} from './image-upload-blocks';
import {
  fitWithinWidth,
  type ImageSize,
  INLINE_IMAGE_DEFAULT_WIDTH_PX,
  LOGO_DEFAULT_WIDTH_PX,
  measureImage,
} from './image-measure';
import { useUploadConsoleFilter } from './upload-console-filter';

export const IMAGE_UPLOAD_ERROR = 'The image could not be uploaded. Please try again.';

const MIME_LABEL: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/gif': 'GIF',
  'image/webp': 'WebP',
  'image/heic': 'HEIC',
  'image/heif': 'HEIF',
  'image/svg+xml': 'SVG',
};

const MIME_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
};

const labelOf = (mimeType: string): string =>
  MIME_LABEL[mimeType] ?? mimeType.split('/').pop()?.toUpperCase() ?? mimeType;

/** Named for whichever list is in force, so a host that narrows `acceptedMimeTypes` sees its own. */
export const unsupportedImageError = (acceptedMimeTypes: string[]): string => {
  const labels = Array.from(new Set(acceptedMimeTypes.map(labelOf)));
  const head = labels.slice(0, -1).join(', ');

  return `Unsupported image type. Use ${head}${labels.length > 1 ? ' or ' : ''}${labels[labels.length - 1] ?? ''}.`;
};

export const imageTooLargeError = (maxFileSizeMb: number): string =>
  `The image must be smaller than ${maxFileSizeMb} MB.`;

const DROP_ZONE_SELECTOR = '.mly-image-drop-zone';

const FILE_INPUT_SELECTOR = 'input[type="file"]';

/** The editor hands a drag or a paste over as an unnamed blob, so the file `uploadImage` sees is built here. */
const blobToImageFile = (blob: Blob, fileNamePrefix: string): File => {
  const extension = MIME_EXTENSION[blob.type] ?? blob.type.split('/').pop() ?? '';

  return new File([blob], `${fileNamePrefix}-${Date.now()}.${extension}`, { type: blob.type });
};

/**
 * The one gate on format and size, applied to every path rather than to the modal alone. The modal
 * only lists what it accepts, but a drag onto the document, a paste, and the node's own file input all
 * reach the upload without passing it.
 */
const readImageRefusal = (file: File, limits: Required<ImageUploadLimits>): string | null => {
  if (!limits.acceptedMimeTypes.includes(file.type)) return unsupportedImageError(limits.acceptedMimeTypes);

  if (file.size > limits.maxFileSizeMb * 1024 * 1024) return imageTooLargeError(limits.maxFileSizeMb);

  return null;
};

const readActiveImageUploadTarget = (editor: Editor): ImageUploadTarget | null => {
  if (editor.isActive(ImageUploadTarget.Logo)) return ImageUploadTarget.Logo;
  if (editor.isActive(ImageUploadTarget.InlineImage)) return ImageUploadTarget.InlineImage;
  if (editor.isActive(ImageUploadTarget.Image)) return ImageUploadTarget.Image;

  return null;
};

/**
 * A new Logo block is an image node: the logo node is a fixed 40, 48 or 64 px square, which squashes a
 * wide logo and offers no size field. The image node keeps the picture's proportions and carries the W and
 * H fields with the aspect lock.
 */
const buildImageNode = (
  target: ImageUploadTarget,
  src: string,
  natural: ImageSize | null,
  maxWidthPx: number
): JSONContent => {
  const type = target === ImageUploadTarget.InlineImage ? 'inlineImage' : 'image';

  if (natural === null) return { type, attrs: { src } };

  const widthCeiling: Record<ImageUploadTarget, number> = {
    [ImageUploadTarget.Image]: maxWidthPx,
    [ImageUploadTarget.Logo]: LOGO_DEFAULT_WIDTH_PX,
    [ImageUploadTarget.InlineImage]: INLINE_IMAGE_DEFAULT_WIDTH_PX,
  };
  const { width, height } = fitWithinWidth(natural, widthCeiling[target]);
  const aspectRatio = natural.width / natural.height;

  return type === 'inlineImage'
    ? { type, attrs: { src, width, height, aspectRatio } }
    : { type, attrs: { src, width: String(width), height: String(height), aspectRatio } };
};

const insertUploadedImages = async (
  editor: Editor,
  target: ImageUploadTarget,
  sources: string[],
  range: { from: number; to: number },
  maxWidthPx: number | null
) => {
  const nodes = await Promise.all(
    sources.map(async (src) =>
      buildImageNode(
        target,
        src,
        maxWidthPx === null ? null : await measureImage(src),
        maxWidthPx ?? DEFAULT_IMAGE_MAX_WIDTH_PX
      )
    )
  );

  if (editor.isDestroyed) return;

  editor.chain().focus().deleteRange(range).insertContent(nodes).run();
};

const replaceUploadedImage = (editor: Editor, target: ImageUploadTarget, src: string) => {
  editor.chain().focus().updateAttributes(target, { src }).run();
};

export interface UseImageUploadOptions {
  /**
   * The live Tiptap instance. Owned by the caller so an editor that already keeps a ref for its own
   * controls keeps exactly one - two refs would drift.
   */
  editorRef: MutableRefObject<Editor | null>;
  /** Base name for a blob the editor hands over unnamed: `${fileNamePrefix}-${Date.now()}.${extension}`. */
  fileNamePrefix: string;
  /** A read-only field intercepts no drop-zone click and offers no modal. */
  isDisabled?: boolean;
  /**
   * Whether a picture is measured and fitted within `imageUpload.maxWidthPx` as it lands (the default). A
   * prose field passes `false`: its picture goes in unsized and the page's own CSS sizes it.
   */
  isSizedOnInsert?: boolean;
}

export interface ImageUpload {
  /** False when the host supplied no `uploadImage`; every image affordance is then left off. */
  isEnabled: boolean;
  /** Wire to `ImageUploadExtension.configure({ onImageUpload })`. Drag and paste land here. */
  onImageUpload: ((blob: Blob) => Promise<string>) | undefined;
  /** Wire to the block palette's `onRequestImageUpload`. */
  requestImageUpload: RequestImageUpload;
  /** Wire to the editor frame's `onClickCapture`. */
  handleEditorContainerClick: (event: MouseEvent<HTMLElement>) => void;
  isModalOpen: boolean;
  /** One for a replace or a logo, otherwise `imageUpload.maxFiles`. */
  modalFilesLimit: number;
  closeModal: () => void;
  handleModalUpload: (files: File[]) => Promise<void>;
  /** The limits in force, for the modal to display. */
  limits: Required<ImageUploadLimits>;
}

/**
 * Everything the editor surfaces do around an image upload: the modal the slash command and the drop
 * zone open, the insert-or-replace once a src comes back, the notice on a refusal, and the console
 * filter. The route, the limits and the notice all come from `DeleditorProvider`, so the hook is the
 * same on an email body and on a prose field.
 *
 * Errors thrown by the host's `uploadImage` are the host's: they are rethrown untouched and never passed
 * to `notify`, because the host's own client has already presented them. Only what the editor itself
 * refuses (format, size, an empty URL) is reported through `notify`.
 */
export const useImageUpload = ({
  editorRef,
  fileNamePrefix,
  isDisabled = false,
  isSizedOnInsert = true,
}: UseImageUploadOptions): ImageUpload => {
  const { uploadImage, imageUpload, notify } = useDeleditorContext();
  const limits: Required<ImageUploadLimits> = { ...DEFAULT_IMAGE_UPLOAD_LIMITS, ...imageUpload };

  /**
   * The editor reads `onImageUpload` and `requestImageUpload` once, when it is built, and never again, so
   * every callback below reads the latest provider values through this ref and keeps a stable identity.
   */
  const latestRef = useRef({ uploadImage, limits, notify, isSizedOnInsert });

  latestRef.current = { uploadImage, limits, notify, isSizedOnInsert };

  /**
   * `useState`, not a toggle rebuilt per render: `requestImageUpload` is captured once by the editor, so
   * setting the value explicitly says what each callback does and keeps all of them stable.
   */
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalFilesLimit, setModalFilesLimit] = useState(1);
  const pendingImageUploadRef = useRef<ImageUploadRequest | null>(null);
  const replaceImageUploadTargetRef = useRef<ImageUploadTarget | null>(null);

  useUploadConsoleFilter();

  const uploadImageFile = useCallback(async (file: File) => {
    const { uploadImage: upload, limits: currentLimits, notify: currentNotify } = latestRef.current;

    const refuse = (message: string): never => {
      currentNotify?.({ message, level: 'error' });
      throw new Error(message);
    };

    if (!upload) return refuse(IMAGE_UPLOAD_ERROR);

    const refusal = readImageRefusal(file, currentLimits);

    if (refusal !== null) return refuse(refusal);

    const fileUrl: unknown = await upload(file);

    if (typeof fileUrl !== 'string' || !fileUrl) return refuse(IMAGE_UPLOAD_ERROR);

    return fileUrl;
  }, []);

  const onImageUpload = useCallback(
    (blob: Blob) => uploadImageFile(blobToImageFile(blob, fileNamePrefix)),
    [fileNamePrefix, uploadImageFile]
  );

  const closeModal = useCallback(() => {
    pendingImageUploadRef.current = null;
    replaceImageUploadTargetRef.current = null;
    setIsModalOpen(false);
  }, []);

  const requestImageUpload = useCallback((request: ImageUploadRequest) => {
    pendingImageUploadRef.current = request;
    replaceImageUploadTargetRef.current = null;
    setModalFilesLimit(
      request.target === ImageUploadTarget.Logo ? 1 : latestRef.current.limits.maxFiles
    );
    setIsModalOpen(true);
  }, []);

  const openReplaceModal = useCallback((target: ImageUploadTarget) => {
    pendingImageUploadRef.current = null;
    replaceImageUploadTargetRef.current = target;
    setModalFilesLimit(1);
    setIsModalOpen(true);
  }, []);

  const handleModalUpload = useCallback(
    async (files: File[]) => {
      const editor = editorRef.current;

      if (files.length === 0 || !editor) return;

      /**
       * Uploaded together, inserted in the order chosen. A file that fails has already been reported by
       * `uploadImageFile` (or by the host); the rest still go in, and the modal stays open only when
       * nothing did.
       */
      const results = await Promise.allSettled(files.map(uploadImageFile));
      const sources = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : []
      );

      if (sources.length === 0) return;

      /**
       * The upload outlived the editor: the surface holding it closed, or it was remounted while the
       * files were in flight. Inserting into a destroyed instance throws inside a promise nobody awaits,
       * so there is nothing to insert into and nobody left to tell.
       */
      if (editor.isDestroyed) return;

      const pendingInsert = pendingImageUploadRef.current;
      const replaceTarget = replaceImageUploadTargetRef.current;
      const { limits: currentLimits, isSizedOnInsert: isSized } = latestRef.current;

      if (pendingInsert) {
        await insertUploadedImages(
          editor,
          pendingInsert.target,
          sources,
          pendingInsert.range,
          isSized ? currentLimits.maxWidthPx : null
        );
      }

      if (!pendingInsert && replaceTarget) replaceUploadedImage(editor, replaceTarget, sources[0]);

      closeModal();
    },
    [closeModal, editorRef, uploadImageFile]
  );

  /**
   * The empty image node renders a drop zone whose file input would open the OS picker. The click is
   * taken in the capture phase, after ProseMirror has set the node selection on mousedown and before the
   * node's own listener runs, so the node under the cursor is already the one clicked.
   */
  const handleEditorContainerClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const editor = editorRef.current;

      if (!editor || isDisabled || !latestRef.current.uploadImage) return;

      const dropZone = (event.target as HTMLElement).closest(DROP_ZONE_SELECTOR);

      // No input left means the node already carries a src, so the click is an ordinary selection.
      if (!dropZone || !dropZone.querySelector(FILE_INPUT_SELECTOR)) return;

      const target = readActiveImageUploadTarget(editor);

      if (target === null) return;

      event.preventDefault();
      event.stopPropagation();
      openReplaceModal(target);
    },
    [editorRef, isDisabled, openReplaceModal]
  );

  return {
    isEnabled: !!uploadImage,
    onImageUpload: uploadImage ? onImageUpload : undefined,
    requestImageUpload,
    handleEditorContainerClick,
    isModalOpen,
    modalFilesLimit,
    closeModal,
    handleModalUpload,
    limits,
  };
};
