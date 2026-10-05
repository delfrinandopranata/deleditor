import type { Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';

/** A "/" glued to one of these is part of a URL ("https://", "a/b"), never the palette. */
const URL_PREFIX = /[:/]$/;

/** A "/" glued to a letter or digit is usually an abbreviation: "N/A", "and/or", "24/7". */
const WORD_PREFIX = /[A-Za-z0-9]$/;

interface ISlashTrigger {
  editor: Editor;
  state: EditorState;
  /** The typed "/" and everything after it, which is the palette's query. */
  range: { from: number; to: number };
}

/**
 * Whether the "/" the author typed opens the block palette; passed as the slash suggestion's `allow`.
 *
 * With `allowedPrefixes: null` the palette opens straight after typed text ("hello/"), so "N/A" or "and/or"
 * followed by Enter inserted a block. After a letter or digit it therefore stays open only while nothing
 * follows the "/" - the next character closes it. After a space, or at the start of a line, any query is fine.
 */
export const isSlashTriggerAllowed = ({ editor, state, range }: ISlashTrigger): boolean => {
  if (editor.isActive('htmlCodeBlock')) return false;

  const previous = state.doc.textBetween(Math.max(0, range.from - 1), range.from);

  if (URL_PREFIX.test(previous)) return false;

  return !WORD_PREFIX.test(previous) || range.to - range.from <= 1;
};
