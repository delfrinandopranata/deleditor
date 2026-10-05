import TiptapLink from '@tiptap/extension-link';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { hasRefusedScheme, hasScheme } from '../utils/links';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    customLink: {
      setIsUrlVariable: (isUrlVariable: boolean) => ReturnType;
    };
  }
}

/**
 * Tiptap's link validator is built from a template literal whose `\-` collapses to `-`, which turns `.-:` in a
 * character class into the range `.` to `:` - so a scheme-less address with a "/" or digit after the domain
 * ("example.org/a") is refused: `setLink` returns false and `renderHTML` writes `href=""`. The bubble's link input
 * applies the link on every keystroke from a controlled value, so the "/" vanished there, and the toolbar
 * popover applied nothing. A scheme-less address is accepted as typed (the host adds `https://` on save);
 * anything with a scheme still has to pass Tiptap's own allow-list, so `javascript:` stays out.
 *
 * A missing href is allowed, as in Tiptap's own validator: `renderHTML` runs this on every render, and the
 * bubble chains `setIsUrlVariable` after a refused `setLink`, which leaves a link mark whose href is null.
 */
export const isAllowedLinkHref = (
  href: string | null | undefined,
  { defaultValidate }: { defaultValidate: (url: string) => boolean }
): boolean => !href || !hasScheme(href) || defaultValidate(href);

const isJunkLink = (href: unknown): boolean =>
  href === null || href === undefined || hasRefusedScheme(String(href));

export const LinkExtension = TiptapLink.extend({
  addOptions() {
    return {
      ...this.parent?.(),
      // What a bare domain gets when it is autolinked or pasted over a selection (Tiptap's own is http).
      defaultProtocol: 'https',
      isAllowedUri: isAllowedLinkHref,
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      isUrlVariable: {
        default: false,
      },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),

      setIsUrlVariable:
        (isUrlVariable) =>
        ({ chain }) => {
          return chain().setMark('link', { isUrlVariable }).run();
        },
    };
  },

  /**
   * A refused href must leave no link behind. The bubble chains `setLink` with a second `setMark('link', ...)`,
   * and when `setLink` is refused the second still runs and leaves a link mark with no href; a script scheme that
   * reached the document by any other path is stripped here too, so it can never be normalised into an https link.
   */
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        key: new PluginKey('linkGuard'),
        appendTransaction: (transactions, _oldState, newState) => {
          const linkType = newState.schema.marks.link;

          if (!linkType || !transactions.some((tr) => tr.docChanged)) {
            return null;
          }

          const tr = newState.tr;

          newState.doc.descendants((node, pos) => {
            node.marks
              .filter(
                (mark) =>
                  mark.type === linkType && isJunkLink(mark.attrs.href)
              )
              .forEach((mark) =>
                tr.removeMark(pos, pos + node.nodeSize, mark)
              );

            return true;
          });

          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
