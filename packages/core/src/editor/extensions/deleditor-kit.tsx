import { AnyExtension, Extension } from '@tiptap/core';

import StarterKit from '@tiptap/starter-kit';
import ListItem from '@tiptap/extension-list-item';
import TextAlign, { TextAlignOptions } from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import Document from '@tiptap/extension-document';
import Focus from '@tiptap/extension-focus';
import Dropcursor from '@tiptap/extension-dropcursor';

import { Color } from './color';
import { HorizontalRule } from './horizontal-rule';
import { Footer } from '../nodes/footer';
import { Spacer } from '../nodes/spacer';
import { LinkCardExtension, LinkCardOptions } from './link-card';
import { ColumnsExtension } from '../nodes/columns/columns';
import { ColumnExtension } from '../nodes/columns/column';
import { SectionExtension } from '../nodes/section/section';
import { ButtonExtension, ButtonOptions } from '../nodes/button/button';
import { LogoExtension } from '../nodes/logo/logo';
import { ImageExtension } from '../nodes/image/image';
import { LinkExtension } from '../nodes/link';
import { LinkOptions } from '@tiptap/extension-link';
import { HeadingExtension } from '../nodes/heading/heading';
import { ParagraphExtension } from '../nodes/paragraph/paragraph';
import { RepeatExtension } from '../nodes/repeat/repeat';
import { BlockExit, SectionExit } from './block-exit';
import { BubbleAutoClose } from './bubble-auto-close';
import { Capitalise } from './capitalise';
import { EscapeGuard, EscapeGuardOptions } from './escape-guard';
import { FontSize } from './font-size';
import { Highlight, HighlightOptions } from './highlight';
import { ImageSizing, ImageSizingOptions } from './image-sizing';
import { ImageSpacing } from './image-spacing';
import { LineHeight } from './line-height';
import {
  ParagraphAfterBlocks,
  ParagraphAfterBlocksOptions,
} from './paragraph-after-blocks';
import { PasteFromOffice } from './paste-from-office';
import { RetainedSelection } from './retained-selection';

export const DEFAULT_TEXT_ALIGNMENTS = ['left', 'center', 'right', 'justify'];

export type DeleditorKitOptions = {
  linkCard?: Partial<LinkCardOptions> | false;
  repeat?: Partial<{}> | false;
  section?: Partial<{}> | false;
  columns?: Partial<{}> | false;
  column?: Partial<{}> | false;
  button?: Partial<ButtonOptions> | false;
  spacer?: Partial<{}> | false;
  logo?: Partial<{}> | false;
  image?: Partial<{}> | false;
  link?: Partial<LinkOptions> | false;
  /**
   * Which blocks can be aligned, and to what. Defaults to left / center / right / justify on paragraphs,
   * headings and footers; a field without a footer node passes `types: ['paragraph', 'heading']`.
   */
  textAlign?: Partial<TextAlignOptions> | false;
  fontSize?: Partial<{}> | false;
  lineHeight?: Partial<{}> | false;
  highlight?: Partial<HighlightOptions> | false;
  capitalise?: Partial<{}> | false;
  imageSizing?: Partial<ImageSizingOptions> | false;
  imageSpacing?: Partial<{}> | false;
  paragraphAfterBlocks?: Partial<ParagraphAfterBlocksOptions> | false;
  /** Enter / ArrowDown on a selected or last block appends a paragraph, and Enter leaves a section. */
  blockExit?: Partial<{}> | false;
  pasteFromOffice?: Partial<{}> | false;
  retainedSelection?: Partial<{}> | false;
  escapeGuard?: Partial<EscapeGuardOptions> | false;
  bubbleAutoClose?: Partial<{}> | false;
};

export const DeleditorKit = Extension.create<DeleditorKitOptions>({
  name: 'deleditor-kit',

  addOptions() {
    return {
      textAlign: {
        types: ['paragraph', 'heading', Footer.name],
        alignments: DEFAULT_TEXT_ALIGNMENTS,
      },
      link: {
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
          class: 'mly:no-underline',
        },
        openOnClick: false,
      },
    };
  },

  addExtensions() {
    const extensions: AnyExtension[] = [
      Document.extend({
        content: '(block|columns)+',
      }),
      StarterKit.configure({
        code: {
          HTMLAttributes: {
            class:
              'mly:px-1 mly:relative mly:py-0.5 mly:bg-[#efefef] mly:text-sm mly:rounded-md mly:tracking-normal mly:font-normal',
          },
        },
        blockquote: {
          HTMLAttributes: {
            class:
              'mly:not-prose mly:border-l-4 mly:border-gray-300 mly:pl-4 mly:mt-4 mly:mb-4 mly:relative',
          },
        },
        bulletList: {
          HTMLAttributes: {
            class: 'mly:relative',
          },
        },
        orderedList: {
          HTMLAttributes: {
            class: 'mly:relative',
          },
        },
        heading: false,
        paragraph: false,
        horizontalRule: false,
        dropcursor: false,
        document: false,
      }) as AnyExtension,
      Underline,
      Color.configure({ types: [TextStyle.name, ListItem.name] }),
      TextStyle.configure(),
      HorizontalRule,
      Footer,
      Focus,
      Dropcursor.configure({
        color: '#555',
        width: 3,
        class: 'ProseMirror-dropcursor',
      }),
      HeadingExtension.configure({
        levels: [1, 2, 3],
        HTMLAttributes: {
          class: 'mly:relative',
        },
      }),
      ParagraphExtension.configure({
        HTMLAttributes: {
          class: 'mly:relative',
        },
      }),
    ];

    if (this.options.textAlign !== false) {
      extensions.push(TextAlign.configure(this.options.textAlign));
    }

    if (this.options.linkCard !== false) {
      extensions.push(LinkCardExtension.configure(this.options.linkCard));
    }

    if (this.options.repeat !== false) {
      extensions.push(RepeatExtension);
    }

    if (this.options.section !== false) {
      extensions.push(SectionExtension);
    }

    if (this.options.columns !== false) {
      extensions.push(ColumnsExtension);
    }

    if (this.options.column !== false) {
      extensions.push(ColumnExtension);
    }

    if (this.options.button !== false) {
      extensions.push(ButtonExtension.configure(this.options.button));
    }

    if (this.options.spacer !== false) {
      extensions.push(Spacer);
    }

    if (this.options.logo !== false) {
      extensions.push(LogoExtension);
    }

    if (this.options.image !== false) {
      extensions.push(ImageExtension);
    }

    if (this.options.link !== false) {
      extensions.push(LinkExtension.configure(this.options.link));
    }

    if (this.options.fontSize !== false) {
      extensions.push(FontSize);
    }

    if (this.options.lineHeight !== false) {
      extensions.push(LineHeight);
    }

    if (this.options.highlight !== false) {
      extensions.push(Highlight.configure(this.options.highlight));
    }

    if (this.options.capitalise !== false) {
      extensions.push(Capitalise);
    }

    if (this.options.imageSizing !== false) {
      extensions.push(ImageSizing.configure(this.options.imageSizing));
    }

    if (this.options.imageSpacing !== false) {
      extensions.push(ImageSpacing);
    }

    if (this.options.paragraphAfterBlocks !== false) {
      extensions.push(
        ParagraphAfterBlocks.configure(this.options.paragraphAfterBlocks)
      );
    }

    if (this.options.blockExit !== false) {
      extensions.push(BlockExit, SectionExit);
    }

    if (this.options.pasteFromOffice !== false) {
      extensions.push(PasteFromOffice);
    }

    if (this.options.retainedSelection !== false) {
      extensions.push(RetainedSelection);
    }

    if (this.options.escapeGuard !== false) {
      extensions.push(EscapeGuard.configure(this.options.escapeGuard));
    }

    if (this.options.bubbleAutoClose !== false) {
      extensions.push(BubbleAutoClose);
    }

    return extensions;
  },
});
