import { describe, expect, it, vi } from 'vitest';

import { image, inlineImage, logo } from '@/blocks/image';
import type { BlockGroupItem, BlockItem } from '@/blocks/types';

import { createEmailBlocks, createProseBlocks, table } from './default-blocks';
import { ImageUploadTarget, wrapImageUploadCommand } from './image-upload-blocks';

const flatten = (groups: BlockGroupItem[]): BlockItem[] =>
  groups.flatMap((group) => group.commands.flatMap((item) => [item, ...(item.commands ?? [])]));

const titled = (groups: BlockGroupItem[], title: string): BlockItem => {
  const found = flatten(groups).find((block) => block.title === title);

  if (!found) throw new Error(`No block titled "${title}".`);

  return found;
};

/** A chain that records what the command does, enough to run a palette entry without an editor. */
const mockEditor = () => {
  const chain = {
    focus: () => chain,
    deleteRange: vi.fn(() => chain),
    insertTable: vi.fn(() => chain),
    run: vi.fn(),
  };

  return { editor: { chain: () => chain } as never, chain };
};

describe('wrapImageUploadCommand', () => {
  it('returns the block untouched when no handler is given', () => {
    expect(wrapImageUploadCommand(image, ImageUploadTarget.Image)).toBe(image);
  });

  it('clears the slash trigger, then asks for an upload at a collapsed range', () => {
    const request = vi.fn();
    const { editor, chain } = mockEditor();
    const wrapped = wrapImageUploadCommand(image, ImageUploadTarget.Logo, request);

    (wrapped as { command: (args: unknown) => void }).command({ editor, range: { from: 7, to: 9 } });

    expect(chain.deleteRange).toHaveBeenCalledWith({ from: 7, to: 9 });
    expect(request).toHaveBeenCalledWith({ target: ImageUploadTarget.Logo, range: { from: 7, to: 7 } });
  });
});

describe('createEmailBlocks', () => {
  it('routes Image, Logo and Inline Image through the upload request', () => {
    const request = vi.fn();
    const groups = createEmailBlocks({ onRequestImageUpload: request });
    const { editor } = mockEditor();

    [
      ['Image', ImageUploadTarget.Image],
      ['Logo', ImageUploadTarget.Logo],
      ['Inline Image', ImageUploadTarget.InlineImage],
    ].forEach(([title, target]) => {
      (titled(groups, title) as { command: (args: unknown) => void }).command({
        editor,
        range: { from: 1, to: 2 },
      });

      expect(request).toHaveBeenLastCalledWith({ target, range: { from: 1, to: 1 } });
    });
  });

  it('keeps the stock image commands when no handler is given', () => {
    const groups = createEmailBlocks();

    expect(titled(groups, 'Image')).toBe(image);
    expect(titled(groups, 'Logo')).toBe(logo);
    expect(titled(groups, 'Inline Image')).toBe(inlineImage);
  });

  it('adds the Table block before the hard break', () => {
    const titles = createEmailBlocks()[0].commands.map((block) => block.title);

    expect(titles.indexOf('Table')).toBe(titles.indexOf('Hard Break') - 1);
  });

  it('inserts a 3x3 table with a header row', () => {
    const { editor, chain } = mockEditor();

    (table as { command: (args: unknown) => void }).command({ editor, range: { from: 1, to: 2 } });

    expect(chain.insertTable).toHaveBeenCalledWith({ rows: 3, cols: 3, withHeaderRow: true });
  });
});

describe('createProseBlocks', () => {
  it('offers only blocks that survive as ordinary HTML', () => {
    const titles = flatten(createProseBlocks()).map((block) => block.title);

    expect(titles).toEqual([
      'Text',
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Bullet List',
      'Numbered List',
      'Blockquote',
      'Image',
      'Table',
      'Divider',
      'Hard Break',
      'Clear Line',
    ]);
  });

  it('routes the Image block through the upload request', () => {
    const request = vi.fn();
    const { editor } = mockEditor();

    (titled(createProseBlocks({ onRequestImageUpload: request }), 'Image') as {
      command: (args: unknown) => void;
    }).command({ editor, range: { from: 3, to: 4 } });

    expect(request).toHaveBeenCalledWith({ target: ImageUploadTarget.Image, range: { from: 3, to: 3 } });
  });
});
