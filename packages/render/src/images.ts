import type { JSONContent } from '@tiptap/core';

/**
 * The image node attribute holding the space below an image, in whole pixels (stored in `IMAGE_GAP_OPTIONS_PX`
 * steps). Every image attribute is spread onto the `<img>` as a React prop, and React warns about a camelCase
 * name it does not know (`gapBelow`) but passes a `data-*` name through.
 */
export const IMAGE_GAP_ATTRIBUTE = 'data-gap-below';

/** 32 is the renderer's own default margin under an image row, so choosing it and leaving the control untouched render the same. */
export const IMAGE_GAP_DEFAULT_PX = 32;
export const IMAGE_GAP_OPTIONS_PX = [0, 8, 16, IMAGE_GAP_DEFAULT_PX];

/** A stored gap is untrusted once it reaches the email HTML, so anything off-list means "no override". */
export const resolveImageGap = (gap: unknown): number | undefined =>
  IMAGE_GAP_OPTIONS_PX.find((option) => option === gap);

const IMG_SRC_ATTRIBUTE = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']*)\2/gi;

/**
 * Applies `rewrite` to every string attribute of every node that `isRewritable` accepts, returning a new
 * document. A host uses it to swap an image address between the form the editor loads and the form that is
 * stored — for example a path only the host's own origin can resolve, against an absolute one every mail
 * client can.
 */
export const rewriteDocImageSrcs = (
  node: JSONContent,
  rewrite: (src: string) => string,
  isRewritable: (value: string) => boolean = () => true,
): JSONContent => ({
  ...node,
  ...node.attrs === undefined
    ? {}
    : {
      attrs: Object.fromEntries(
        Object.entries(node.attrs).map(([key, value]) => [
          key,
          typeof value === 'string' && isRewritable(value) ? rewrite(value) : value,
        ]),
      ),
    },
  ...node.content === undefined
    ? {}
    : { content: node.content.map((child) => rewriteDocImageSrcs(child, rewrite, isRewritable)) },
});

/** {@link rewriteDocImageSrcs} for HTML: the `src` of every `<img>`, leaving the rest of the markup byte-exact. */
export const rewriteHtmlImageSrcs = (html: string, rewrite: (src: string) => string): string =>
  html.replace(
    IMG_SRC_ATTRIBUTE,
    (_match, prefix: string, quote: string, src: string) => `${prefix}${quote}${rewrite(src)}${quote}`,
  );
