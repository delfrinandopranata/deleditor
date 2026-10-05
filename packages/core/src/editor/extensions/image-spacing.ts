import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import { IMAGE_GAP_ATTRIBUTE } from '@/editor/utils/image-spacing';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageSpacing: {
      /** Sets the whole-pixel gap below the selected image; `null` returns it to the renderer's default. */
      setImageGap: (gap: number | null) => ReturnType;
    };
  }
}

/**
 * Gap below an image, stored as `data-gap-below` (whole px; see `IMAGE_GAP_ATTRIBUTE` for why it is a `data-*`
 * name) on the `image` node so a stack of images can sit tight or loose. The renderer has to write it as the image
 * row's bottom margin; in the editor a node decoration applies the same margin to the image's wrapper.
 */
export const ImageSpacing = Extension.create({
  name: 'imageSpacing',

  addGlobalAttributes() {
    return [
      {
        types: ['image'],
        attributes: {
          [IMAGE_GAP_ATTRIBUTE]: {
            default: null,
            // `Number.parseFloat`, not `Number(...) || null`: a gap of 0 is the flush stack and must survive.
            parseHTML: (element) => {
              const gap = Number.parseFloat(element.getAttribute(IMAGE_GAP_ATTRIBUTE) ?? '');

              return Number.isFinite(gap) ? gap : null;
            },
            renderHTML: (attributes) => (
              attributes[IMAGE_GAP_ATTRIBUTE] === null ? {} : { [IMAGE_GAP_ATTRIBUTE]: attributes[IMAGE_GAP_ATTRIBUTE] }
            ),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setImageGap: (gap) => ({ commands }) => commands.updateAttributes('image', { [IMAGE_GAP_ATTRIBUTE]: gap }),
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('imageSpacing'),
        props: {
          decorations: (state) => {
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (node.type.name === 'image' && typeof node.attrs[IMAGE_GAP_ATTRIBUTE] === 'number') {
                decorations.push(Decoration.node(pos, pos + node.nodeSize, { style: `margin-bottom: ${node.attrs[IMAGE_GAP_ATTRIBUTE]}px;` }));
              }

              return true;
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

