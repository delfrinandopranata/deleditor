import type { BlockItem } from '@/blocks/types';

/**
 * The three nodes that carry an uploaded image. Each value is the node name Tiptap answers
 * `isActive` and `updateAttributes` for, so the enum doubles as the argument to both.
 */
export enum ImageUploadTarget {
  Image = 'image',
  Logo = 'logo',
  InlineImage = 'inlineImage',
}

export interface ImageUploadRequest {
  target: ImageUploadTarget;
  /** Collapsed at the point the slash command was typed, so the node lands where it was asked for. */
  range: { from: number; to: number };
}

export type RequestImageUpload = (request: ImageUploadRequest) => void;

/**
 * Replaces a palette block's own command with a request to the caller, so a slash command opens the
 * upload modal instead of dropping the editor's own drop-zone node into the document. A block is returned
 * untouched when no handler is given, which is what keeps a palette built outside an editor usable.
 *
 * The trigger text goes at command time rather than when the upload lands. Its presence is what
 * keeps the slash palette open, so leaving it there floats the block list over the upload modal -
 * on top of the modal's own buttons. Deleting it closes the palette, and it also means cancelling
 * the upload no longer strands the typed `/image` in the document. The request then carries a
 * collapsed range marking where the node belongs.
 */
export const wrapImageUploadCommand = (
  block: BlockItem,
  target: ImageUploadTarget,
  onRequestImageUpload?: RequestImageUpload
): BlockItem => {
  if (!onRequestImageUpload || !('command' in block) || block.command === undefined) {
    return block;
  }

  return {
    ...block,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      onRequestImageUpload({ target, range: { from: range.from, to: range.from } });
    },
  };
};
