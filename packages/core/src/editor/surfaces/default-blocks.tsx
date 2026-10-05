import { Table } from 'lucide-react';

import { image, inlineImage, logo } from '@/blocks/image';
import { bulletList, orderedList } from '@/blocks/list';
import { divider } from '@/blocks/layout';
import type { BlockGroupItem, BlockItem } from '@/blocks/types';
import {
  blockquote,
  clearLine,
  hardBreak,
  heading1,
  heading2,
  heading3,
  text,
} from '@/blocks/typography';
import { DEFAULT_SLASH_COMMANDS } from '@/editor/extensions/slash-command/default-slash-commands';

import {
  ImageUploadTarget,
  type RequestImageUpload,
  wrapImageUploadCommand,
} from './image-upload-blocks';

/**
 * Inserts a 3x3 table with a header row. Needs the table schema, which `createTableExtensions()` registers - the
 * email and prose surfaces both do.
 */
export const table: BlockItem = {
  title: 'Table',
  description: 'Insert a table',
  searchTerms: ['table', 'grid', 'rows', 'columns'],
  icon: <Table className="mly:h-4 mly:w-4" />,
  command: ({ editor, range }) => {
    editor
      .chain()
      .focus()
      .deleteRange(range)
      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
      .run();
  },
};

export interface CreateBlocksOptions {
  /**
   * Given, the image blocks ask the caller for a file instead of dropping the editor's own drop zone into the
   * document. Omitted, they keep their own command, which is what makes a palette built outside an editor usable.
   */
  onRequestImageUpload?: RequestImageUpload;
}

const IMAGE_TARGETS = new Map<BlockItem, ImageUploadTarget>([
  [image, ImageUploadTarget.Image],
  [logo, ImageUploadTarget.Logo],
  [inlineImage, ImageUploadTarget.InlineImage],
]);

const withImageUploads = (
  items: BlockItem[],
  onRequestImageUpload?: RequestImageUpload
): BlockItem[] =>
  items.map((item) => {
    if (item.commands) {
      return { ...item, commands: withImageUploads(item.commands, onRequestImageUpload) };
    }

    const target = IMAGE_TARGETS.get(item);

    return target ? wrapImageUploadCommand(item, target, onRequestImageUpload) : item;
  });

/**
 * The slash palette for an email body: the default palette with the image blocks routed through the upload
 * modal and a Table block added before the hard break.
 */
export const createEmailBlocks = ({
  onRequestImageUpload,
}: CreateBlocksOptions = {}): BlockGroupItem[] =>
  DEFAULT_SLASH_COMMANDS.map((group, groupIndex) => {
    const commands = withImageUploads(group.commands, onRequestImageUpload);

    if (groupIndex > 0) return { ...group, commands };

    const hardBreakIndex = commands.indexOf(hardBreak);

    return {
      ...group,
      commands:
        hardBreakIndex === -1
          ? [...commands, table]
          : [...commands.slice(0, hardBreakIndex), table, ...commands.slice(hardBreakIndex)],
    };
  });

/**
 * The slash palette for prose - a description, an article, anything read as a web page rather than in an
 * inbox. Buttons, logos, footers, columns, sections, spacers and link cards are email layout, and several
 * only mean anything once the renderer has turned the document into a table, so the palette keeps the
 * blocks that survive as ordinary HTML.
 *
 * Narrowing the menu is most of it: the matching node extensions are switched off in `DeleditorKit` where the
 * field is built, so a block that is not offered here mostly cannot arrive by paste either. Columns are the
 * exception - the kit's document requires that group to exist - so they stay registered and are simply never
 * offered. Tables are the one email-layout exception: `EditorField` registers the same table schema the email
 * editor does.
 */
export const createProseBlocks = ({
  onRequestImageUpload,
}: CreateBlocksOptions = {}): BlockGroupItem[] => [
  {
    title: 'Blocks',
    commands: [
      text,
      heading1,
      heading2,
      heading3,
      bulletList,
      orderedList,
      blockquote,
      wrapImageUploadCommand(image, ImageUploadTarget.Image, onRequestImageUpload),
      table,
      divider,
      hardBreak,
      clearLine,
    ],
  },
];
