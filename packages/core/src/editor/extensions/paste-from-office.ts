import { Extension } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

import { cleanOfficeHtml, isOfficeHtml } from '@/editor/utils/paste-from-office';

const LIST_NODES = ['bulletList', 'orderedList'];

/**
 * A slice that starts with a list parses with its first item open on the left (`ul > li > p`), so pasting into an
 * empty paragraph or table cell merges that item's text into the open paragraph: the first item arrived as plain
 * text and only the rest became a list. Closing the left edge makes every item a list item.
 */
export const closeLeadingList = (slice: Slice): Slice =>
  slice.openStart > 0 && LIST_NODES.includes(slice.content.firstChild?.type.name ?? '')
    ? new Slice(slice.content, 0, 0)
    : slice;

/**
 * Word and Outlook put a rendered PNG of the selection on the clipboard beside its HTML. The image-upload paste
 * handler takes any clipboard file first, so a pasted table arrived as that picture. HTML that carries text is a
 * document; a lone image has none.
 */
export const hasTextHtml = (html: string): boolean =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() !== '';

/**
 * Cleans Word and Outlook clipboard HTML before ProseMirror parses it, so bold, italic, headings,
 * lists, links and tables survive a paste. Anything that is not Office HTML passes through untouched.
 */
export const PasteFromOffice = Extension.create({
  name: 'pasteFromOffice',
  // Ahead of the image-upload extension (100), whose `handlePaste` would otherwise take the clipboard's PNG first.
  priority: 1000,

  addProseMirrorPlugins() {
    // Set by the HTML transform, read by the slice transform of the same paste: a slice copied from this editor
    // legitimately opens mid-list and must keep doing so.
    let isOfficePaste = false;

    return [
      new Plugin({
        key: new PluginKey('pasteFromOffice'),
        props: {
          handlePaste: (view, event) => {
            const html = event.clipboardData?.getData('text/html') ?? '';

            if (!event.clipboardData?.files.length || !hasTextHtml(html)) return false;

            event.preventDefault();
            // A fresh event carries no files, so this does not come back here or reach the image handler.
            view.pasteHTML(html, new Event('paste') as ClipboardEvent);

            return true;
          },
          transformPastedHTML: (html) => {
            isOfficePaste = isOfficeHtml(html);

            return isOfficePaste ? cleanOfficeHtml(html) : html;
          },
          transformPasted: (slice) => (isOfficePaste ? closeLeadingList(slice) : slice),
        },
      }),
    ];
  },
});
