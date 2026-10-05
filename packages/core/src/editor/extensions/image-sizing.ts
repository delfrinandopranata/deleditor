import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';

import { DEFAULT_IMAGE_MAX_WIDTH_PX } from '@/editor/utils/image-sizing';

const IMAGE = 'image';
const INLINE_IMAGE = 'inlineImage';

/** A repeat of the same ratio only drifts by rounding; anything past this is an edit to one side. */
const RATIO_TOLERANCE = 0.02;

/**
 * Where an inline image's ratio travels in HTML (copy, paste, `setContent`). A `data-*` name, as the image gap's
 * (`IMAGE_GAP_ATTRIBUTE`): image attributes are spread onto the `<img>` and React warns about a camelCase one.
 */
const ASPECT_RATIO_ATTRIBUTE = 'data-aspect-ratio';

const readPixels = (value: unknown): number | null => {
  const pixels = Number(value);

  return Number.isFinite(pixels) && pixels > 0 ? Math.round(pixels) : null;
};

const readRatio = (value: unknown): number | null => {
  const ratio = Number(value);

  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
};

interface PixelSize {
  width: number;
  height: number;
}

export interface ImageSizingOptions {
  /** The widest a picture may be, in pixels. The email body by default; a prose field passes `Infinity`. */
  maxWidth: number;
}

/** Never wider than `maxWidth`; the height follows so the proportions survive. */
const capToMaxWidth = ({ width, height }: PixelSize, maxWidth: number): PixelSize =>
  width > maxWidth
    ? { width: maxWidth, height: Math.max(1, Math.round((height * maxWidth) / width)) }
    : { width, height };

/**
 * Block image: when the aspect lock is on, the side the author did not touch follows the one they did,
 * whichever path wrote it (drag, W field, H field), and both end up whole pixels.
 */
const settleImage = (
  attrs: Record<string, unknown>,
  previous: Record<string, unknown> | undefined,
  maxWidth: number,
): PixelSize | null => {
  const width = readPixels(attrs.width);
  const height = readPixels(attrs.height);

  if (width === null || height === null) return null;

  const ratio = readRatio(attrs.aspectRatio) ?? width / height;
  const isLocked = attrs.lockAspectRatio !== false;
  const hasWidthChanged = !!previous && readPixels(previous.width) !== width;
  const hasHeightChanged = !!previous && readPixels(previous.height) !== height;

  if (isLocked && hasWidthChanged && !hasHeightChanged) {
    return capToMaxWidth({ width, height: Math.round(width / ratio) }, maxWidth);
  }

  if (isLocked && hasHeightChanged && !hasWidthChanged) {
    return capToMaxWidth({ width: Math.round(height * ratio), height }, maxWidth);
  }

  return capToMaxWidth({ width, height }, maxWidth);
};

/**
 * Inline image: the size field writes the same number into width and height, which squares any
 * picture. The ratio stored at insert time restores the width from the height.
 */
const settleInlineImage = (attrs: Record<string, unknown>, maxWidth: number): PixelSize | null => {
  const width = readPixels(attrs.width);
  const height = readPixels(attrs.height);
  const ratio = readRatio(attrs.aspectRatio);

  if (width === null || height === null) return null;

  const isOffRatio = ratio !== null && Math.abs(width / height - ratio) / ratio > RATIO_TOLERANCE;

  return capToMaxWidth({ width: isOffRatio ? Math.round(height * ratio) : width, height }, maxWidth);
};

/**
 * Reads what a node of the new document looked like before these transactions. A position is not stable across
 * an edit - typing above shifts every image below it - so the new position is mapped back through the inverted
 * steps, and only trusted when mapping it forward again lands on the same place: a node the transactions
 * inserted maps back onto whatever used to follow it, and that is not its previous version.
 */
const createPreviousReader = (transactions: readonly Transaction[], oldDoc: ProseMirrorNode) => {
  const toNewDoc = new Mapping(transactions.flatMap((transaction) => transaction.mapping.maps));
  const toOldDoc = toNewDoc.invert();

  return (pos: number, name: string): Record<string, unknown> | undefined => {
    const oldPos = toOldDoc.map(pos);
    const node = toNewDoc.map(oldPos) === pos ? oldDoc.nodeAt(oldPos) : null;

    return node?.type.name === name ? node.attrs : undefined;
  };
};

/**
 * Image sizes are whole pixels, a picture is never wider than `maxWidth` (the email body unless a field lifts
 * it), and a resize keeps the picture's proportions. The editor's own fields write fractional values
 * (848.5092667203868) and the inline image field squares the picture; this settles both after the fact,
 * since each field writes its own value without knowing the others.
 */
export const ImageSizing = Extension.create<ImageSizingOptions>({
  name: 'imageSizing',

  addOptions() {
    return { maxWidth: DEFAULT_IMAGE_MAX_WIDTH_PX };
  },

  addGlobalAttributes() {
    return [
      {
        types: [INLINE_IMAGE],
        attributes: {
          aspectRatio: {
            default: null,
            parseHTML: (element) => readRatio(element.getAttribute(ASPECT_RATIO_ATTRIBUTE)),
            renderHTML: (attributes) => {
              const ratio = readRatio(attributes.aspectRatio);

              return ratio === null ? {} : { [ASPECT_RATIO_ATTRIBUTE]: ratio };
            },
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const { maxWidth } = this.options;

    return [
      new Plugin({
        key: new PluginKey('imageSizing'),
        appendTransaction: (transactions, oldState, newState) => {
          if (!transactions.some((transaction) => transaction.docChanged)) return null;

          const tr = newState.tr;
          const readPrevious = createPreviousReader(transactions, oldState.doc);

          newState.doc.descendants((node, pos) => {
            const name = node.type.name;

            if (name !== IMAGE && name !== INLINE_IMAGE) return true;

            const settled = name === IMAGE
              ? settleImage(node.attrs, readPrevious(pos, name), maxWidth)
              : settleInlineImage(node.attrs, maxWidth);

            if (!settled) return false;

            const next = name === IMAGE
              ? { width: String(settled.width), height: String(settled.height) }
              : { width: settled.width, height: settled.height };

            if (String(node.attrs.width) === String(next.width) && String(node.attrs.height) === String(next.height)) {
              return false;
            }

            tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next });

            return false;
          });

          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
