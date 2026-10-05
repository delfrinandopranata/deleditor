import type { JSONContent } from '@tiptap/core';
import { Deleditor } from './deleditor';
import type { DeleditorConfig, RenderOptions } from './deleditor';

export async function render(
  content: JSONContent,
  config?: DeleditorConfig & RenderOptions
): Promise<string> {
  const { theme, preview, ...rest } = config || {};

  const deleditor = new Deleditor(content);
  deleditor.setPreviewText(preview);
  deleditor.setTheme(theme || {});

  return deleditor.render(rest);
}
