import type { JSONContent } from '@tiptap/core';

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Anything that is not a bare web address is left exactly as typed: a scheme (`mailto:`, `tel:`,
 * `https:`), an in-page anchor, a path, or a merge tag.
 */
const isBareAddress = (value: string): boolean =>
  !HAS_SCHEME.test(value)
  && !/^[#/{]/.test(value)
  && !/[\s<>]/.test(value)
  // Brackets are refused in the host only (`alert(1)` is not an address); a path keeps them, as in
  // `en.wikipedia.org/wiki/Python_(programming_language)`.
  && !/[()]/.test(value.split(/[/?#]/, 1)[0]);

/** Schemes a link may carry; Tiptap's own allow-list, so a toolbar refusal and a save-time refusal agree. */
const ALLOWED_SCHEME = /^(?:https?|ftps?|mailto|tel|callto|sms|cid|xmpp):/i;

const SCHEME_NOISE = /[\s\u0000-\u001f\u180e]/g;

/** A value that opens with a scheme outside the allow-list (`javascript:`, `data:`, `vbscript:` ...). */
export const hasRefusedScheme = (value: string | null | undefined): boolean => {
  const compact = (value ?? '').replace(SCHEME_NOISE, '');

  return HAS_SCHEME.test(compact) && !ALLOWED_SCHEME.test(compact);
};

/** `local@domain.tld` with no space or "/": simple on purpose, it only has to tell an address from a web link. */
const BARE_EMAIL_ADDRESS = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;

/** A bare web address gets `https://`, a bare email address gets `mailto:`, anything else is left as typed. */
export const withHttpsProtocol = (value: string): string => {
  const trimmed = value.trim();

  if (!trimmed) return value;

  if (!isBareAddress(trimmed)) return trimmed;

  return BARE_EMAIL_ADDRESS.test(trimmed) ? `mailto:${trimmed}` : `https://${trimmed}`;
};

/** Each node keeps its link in a different attribute: the link mark's `href`, an image's `externalLink`, a button's `url`. */
const LINK_ATTRS_BY_HOST: Record<string, { attr: string; variableFlag?: string }> = {
  link: { attr: 'href', variableFlag: 'isUrlVariable' },
  image: { attr: 'externalLink', variableFlag: 'isExternalLinkVariable' },
  inlineImage: { attr: 'externalLink', variableFlag: 'isExternalLinkVariable' },
  button: { attr: 'url', variableFlag: 'isUrlVariable' },
};

const normaliseAttrs = (type: string | undefined, attrs: Record<string, unknown> | undefined) => {
  const host = type ? LINK_ATTRS_BY_HOST[type] : undefined;

  if (!host || !attrs) return attrs;

  const value = attrs[host.attr];

  if (typeof value !== 'string' || (host.variableFlag && attrs[host.variableFlag] === true)) return attrs;

  // A button's or image's link has no mark to drop, so a refused scheme is emptied instead.
  if (hasRefusedScheme(value)) return { ...attrs, [host.attr]: '' };

  const next = withHttpsProtocol(value);

  return next === value ? attrs : { ...attrs, [host.attr]: next };
};

/**
 * Adds `https://` (`mailto:` for an email address) to every link the author typed without a protocol, and drops
 * a text link whose scheme is refused so it never reaches the saved email.
 * Run on save, never while typing, so a half-typed address is not rewritten under the cursor.
 */
export const normaliseDocLinks = (node: JSONContent): JSONContent => {
  const attrs = normaliseAttrs(node.type, node.attrs);
  const content = node.content?.map(normaliseDocLinks);
  const marks = node.marks
    ?.filter((mark) => !(mark.type === 'link' && hasRefusedScheme(mark.attrs?.href as string | undefined)))
    .map((mark) => ({ ...mark, attrs: normaliseAttrs(mark.type, mark.attrs) }));

  return {
    ...node,
    ...(attrs ? { attrs } : {}),
    ...(content ? { content } : {}),
    ...(marks ? { marks } : {}),
  };
};

const ANCHOR_HREF = /(<a\b[^>]*?\shref=")([^"]*)(")/gi;

/** `normaliseDocLinks` for fields that store HTML: every `<a href>` typed without a protocol gets one. */
export const normaliseHtmlLinks = (html: string): string =>
  html.replace(ANCHOR_HREF, (_match, open: string, href: string, close: string) => `${open}${withHttpsProtocol(href)}${close}`);
