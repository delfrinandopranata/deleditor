import type { JSONContent } from '@tiptap/core';

export enum DocNodeType {
  Doc = 'doc',
  Paragraph = 'paragraph',
  Heading = 'heading',
  BulletList = 'bulletList',
  OrderedList = 'orderedList',
  ListItem = 'listItem',
  Blockquote = 'blockquote',
  HorizontalRule = 'horizontalRule',
  HardBreak = 'hardBreak',
  Text = 'text',
  Image = 'image',
  HtmlCodeBlock = 'htmlCodeBlock',
  Variable = 'variable',
  Table = 'table',
  TableRow = 'tableRow',
  TableHeader = 'tableHeader',
  TableCell = 'tableCell',
}

export enum DocMarkType {
  Bold = 'bold',
  Italic = 'italic',
  Underline = 'underline',
  Strike = 'strike',
  Code = 'code',
  Link = 'link',
  /** The mark the font-size control adds `fontSize` onto. */
  TextStyle = 'textStyle',
  /** Background-colour highlight. */
  Highlight = 'highlight',
}

/** Freezes a plain JSON value all the way down, so a shared constant cannot be edited by whoever holds it. */
const frozenDeep = <T>(value: T): T => {
  if (typeof value !== 'object' || value === null) return value;

  const frozenEntries = Array.isArray(value)
    ? value.map(frozenDeep)
    : Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, frozenDeep(item)]),
    );

  return Object.freeze(frozenEntries) as T;
};

/**
 * The blank design every "new" surface starts from. Frozen because the editor rewrites deprecated nodes
 * in place, and a singleton handed to the editor by reference would be rewritten for every consumer at once —
 * seed the editor through {@link cloneDoc}.
 */
export const EMPTY_DOC: JSONContent = frozenDeep<JSONContent>({
  type: DocNodeType.Doc,
  content: [{ type: DocNodeType.Paragraph }],
});

/**
 * The editor mutates the document it is handed — `replaceDeprecatedNode` reassigns `attrs` and `type` on
 * the nodes it walks — so the editor is always seeded with a detached copy. Sharing the object instead makes
 * opening a design look like an edit, and autosaves a version the author never asked for.
 */
export const cloneDoc = (doc: JSONContent): JSONContent => JSON.parse(JSON.stringify(doc)) as JSONContent;

export const CONDITIONAL_BLOCK_ERROR = 'Conditional content is only supported on text and heading blocks '
  + '— the sent email would be missing it. Remove the "Show if" rule from every other block to continue.';

export const SENTINEL_LEAK_ERROR = 'A "Show if" rule could not be written back as a conditional marker.';

export const SHOW_IF_KEY_HINT = 'Use letters, digits, underscores and full stops only — for example '
  + 'resume_critique or resume_critique.venue_map_url.';

export const conditionalKeyError = (key: string): string =>
  `"${key}" is not a valid "Show if" rule. ${SHOW_IF_KEY_HINT}`;

/** Blocks whose rendered element opens straight onto its inline content, so a marker can be lifted back out of it. */
export const CONDITIONAL_CAPABLE_NODE_TYPES: DocNodeType[] = [DocNodeType.Paragraph, DocNodeType.Heading];

const CONDITIONAL_CAPABLE_NODE_TYPE_NAMES = new Set<string>(CONDITIONAL_CAPABLE_NODE_TYPES);

const CLOSE_SENTINEL = '⟦ENDIF⟧';
const SENTINEL_RESIDUE = /[⟦⟧]/;
const SENTINEL_OPEN_CHARACTER = /⟦/g;
const SENTINEL_CLOSE_CHARACTER = /⟧/g;
const RENDERED_OPEN_SENTINEL = /<([a-zA-Z][^\s/>]*)((?:\s[^>]*)?)>⟦IF:([^⟧]+)⟧/g;
const RENDERED_CLOSE_SENTINEL = /⟦ENDIF⟧<\/([a-zA-Z][^\s/>]*)>/g;

/** A Handlebars context path and nothing else, so a key can neither close the expression nor call a helper. */
const SHOW_IF_KEY_PATH = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/;

const openSentinel = (key: string): string => `⟦IF:${key}⟧`;

const sentinelNode = (text: string): JSONContent => ({ type: DocNodeType.Text, text });

/**
 * The sentinel brackets are editor plumbing, so no author-controlled string may carry them: a typed `⟦ENDIF⟧`
 * would otherwise lift into a real `{{/if}}` and make Handlebars reject the body for every recipient at send.
 * They become the ASCII brackets that read the same rather than being dropped, so nothing the author wrote
 * disappears from the sent email — and any bracket left in the rendered HTML is then a failed lift, never copy.
 */
const withoutSentinelCharacters = (text: string): string =>
  text.replace(SENTINEL_OPEN_CHARACTER, '[').replace(SENTINEL_CLOSE_CHARACTER, ']');

const neutralisedValue = (value: unknown): unknown => {
  if (typeof value === 'string') return withoutSentinelCharacters(value);

  if (Array.isArray(value)) return value.map(neutralisedValue);

  if (typeof value !== 'object' || value === null) return value;

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, neutralisedValue(item)]),
  );
};

/** Author text and attributes only — the real sentinels are added after the walk, by {@link bracketRegion}. */
const withNeutralisedStrings = (node: JSONContent): JSONContent => ({
  ...node,
  ...node.text === undefined ? {} : { text: withoutSentinelCharacters(node.text) },
  ...node.attrs === undefined ? {} : { attrs: neutralisedValue(node.attrs) as JSONContent['attrs'] },
});

const conditionalKeyOf = (node: JSONContent): string => {
  const showIfKey = (node.attrs as { showIfKey?: unknown } | undefined)?.showIfKey;

  return typeof showIfKey === 'string' ? showIfKey.trim() : '';
};

/**
 * Shape check only. Any Tiptap body is `{ type: 'doc' }`, so a host that stores more than one body format
 * must also gate on its own format marker.
 */
export const isDoc = (value: unknown): value is JSONContent =>
  typeof value === 'object'
  && value !== null
  && (value as { type?: unknown }).type === 'doc';

const EMPTY_STRUCTURE_TYPES = new Set<string>([
  DocNodeType.Doc,
  DocNodeType.Paragraph,
  DocNodeType.Heading,
  DocNodeType.BulletList,
  DocNodeType.OrderedList,
  DocNodeType.ListItem,
  DocNodeType.Blockquote,
  DocNodeType.HardBreak,
]);

const nodeHasEditorContent = (node: JSONContent): boolean => {
  if (node.type === DocNodeType.Text) return !!node.text?.trim();
  if (node.type && !EMPTY_STRUCTURE_TYPES.has(node.type)) return true;

  return (node.content ?? []).some(nodeHasEditorContent);
};

export const docHasEditorContent = (doc: JSONContent | null | undefined): boolean =>
  !!doc && nodeHasEditorContent(doc);

export const isConditionalCapableNode = (node: JSONContent): boolean =>
  CONDITIONAL_CAPABLE_NODE_TYPE_NAMES.has(node.type ?? '');

const conditionalKeysOf = (node: JSONContent): string[] => {
  const key = conditionalKeyOf(node);
  const nested = (node.content ?? []).flatMap(conditionalKeysOf);

  return key ? [key, ...nested] : nested;
};

/**
 * Every rule already written into the document, first use first, so the author reuses `resume_critique`
 * instead of coining `resume-critique` — a key that misses the Handlebars context resolves to nothing.
 */
export const collectConditionalKeys = (doc: JSONContent): string[] => Array.from(new Set(conditionalKeysOf(doc)));

export const isValidConditionalKey = (key: string): boolean => SHOW_IF_KEY_PATH.test(key.trim());

/**
 * The first rule in the document that is not a plain context path. Such a key passes every other guard and
 * only fails at send — `a}}{{/if}}{{#if b` closes the expression and silently empties the block, `a&b` is
 * HTML-escaped into a key that can never match, and a key holding a space parses as a helper call.
 */
export const findInvalidConditionalKey = (doc: JSONContent): string | null =>
  conditionalKeysOf(doc).find((key) => !isValidConditionalKey(key)) ?? null;

/**
 * A "Show if" rule on a block that cannot carry a marker inside its own element. The renderer evaluates
 * `showIfKey` at export against an empty payload and DELETES the node, so such a document cannot be
 * exported without losing that section.
 */
export const hasUnsupportedConditionalNode = (node: JSONContent): boolean => {
  if (!!conditionalKeyOf(node) && !isConditionalCapableNode(node)) return true;

  return (node.content ?? []).some(hasUnsupportedConditionalNode);
};

/** Siblings sharing one rule are one region, so the markers bracket the run rather than repeat per block. */
const conditionalRegions = (nodes: JSONContent[]): JSONContent[][] => nodes
  .reduce((regions: JSONContent[][], node) => {
    const previous = regions[regions.length - 1];
    const key = conditionalKeyOf(node);
    const isSameRegion = !!previous && !!key && conditionalKeyOf(previous[0]) === key;

    return isSameRegion ? [...regions.slice(0, -1), [...previous, node]] : [...regions, [node]];
  }, []);

const bracketRegion = (region: JSONContent[]): JSONContent[] => {
  const key = conditionalKeyOf(region[0]);

  if (!key || !region.every(isConditionalCapableNode)) return region;

  return region.map((node, index) => ({
    ...node,
    attrs: { ...node.attrs, showIfKey: null },
    content: [
      ...index === 0 ? [sentinelNode(openSentinel(key))] : [],
      ...node.content ?? [],
      ...index === region.length - 1 ? [sentinelNode(CLOSE_SENTINEL)] : [],
    ],
  }));
};

/**
 * Carries every "Show if" rule out as literal text the renderer keeps, because the renderer offers no hook for
 * emitting a conditional and drops the node instead. `⟦`/`⟧` survive the renderer unescaped, so
 * {@link liftConditionalMarkers} can find them again in the rendered HTML — and they are stripped from every
 * author-controlled string on the way through, so a typed one can never be mistaken for a real marker.
 */
export const withConditionalSentinels = (node: JSONContent): JSONContent => {
  const safe = withNeutralisedStrings(node);

  if (!safe.content) return safe;

  const walked = safe.content.map(withConditionalSentinels);

  return { ...safe, content: conditionalRegions(walked).flatMap(bracketRegion) };
};

/**
 * Moves each sentinel outside the element the renderer wrapped it in, so `{{#if}}` brackets the whole
 * block the way every stored body does. Author text reaches here with its own brackets already neutralised,
 * so a surviving one means a real pairing was not recovered — emitting it would put editor plumbing into a
 * sent email.
 */
export const liftConditionalMarkers = (html: string): string => {
  const lifted = html
    .replace(RENDERED_OPEN_SENTINEL, '{{#if $3}}<$1$2>')
    .replace(RENDERED_CLOSE_SENTINEL, '</$1>{{/if}}');

  if (SENTINEL_RESIDUE.test(lifted)) throw new Error(SENTINEL_LEAK_ERROR);

  return lifted;
};

/**
 * The default theme deep-merges, so omitting `webFont` still emits Inter from
 * rsms.me. Strip that src on persist and preview; the family name stays.
 */
export const stripRemoteWebFont = (html: string): string =>
  html.replace(/src:\s*url\([^)]*rsms\.me[^)]*\)\s*format\([^)]*\);?/gi, '');

/**
 * Attribute values are skipped whole, so a `>` inside `alt` does not end the tag, and the repetition
 * is bounded because an unterminated `<img` would otherwise make the scan quadratic in the document
 * size - an 800 KB malformed paste took 4.7s unbounded against 25ms here.
 */
const IMAGE_TAG = /<img\b(?:[^>"']|"[^"]*"|'[^']*'){0,2048}>/gi;
const IMAGE_TAG_OPENING = /^<img\b/i;
/** `[\s\S]` rather than `.` because a pasted style attribute can span a line break. */
const IMAGE_STYLE_ATTRIBUTE = /(\sstyle=)(["'])([\s\S]*?)\2/i;
/** Anchored to a declaration boundary so `min-height` / `line-height` / `max-height` are left alone. */
const FIXED_HEIGHT_DECLARATION = /(^|;)(\s*)height:\s*\d+(?:\.\d+)?px/gi;
const CLAMPED_WIDTH_DECLARATION = /(^|;)\s*max-width:\s*100%/i;
const FIXED_HEIGHT_ATTRIBUTE = /\sheight=(["'])[^"']*\1/i;
const TRAILING_SEPARATOR = /;\s*$/;
const CLAMPED_WIDTH = 'max-width:100%';
const RESPONSIVE_STYLE = `${CLAMPED_WIDTH};height:auto`;

const withResponsiveStyle = (declarations: string): string => {
  const scaled = declarations.replace(FIXED_HEIGHT_DECLARATION, '$1$2height:auto');

  if (CLAMPED_WIDTH_DECLARATION.test(scaled)) return scaled;

  const trimmed = scaled.replace(TRAILING_SEPARATOR, '');

  return trimmed === '' ? CLAMPED_WIDTH : `${trimmed};${CLAMPED_WIDTH}`;
};

/**
 * The renderer writes every image as a fixed `width`/`height` pixel pair - a block image adds
 * `max-width:100%`, an inline one does not. On a phone narrower than the image the client clamps the
 * width but keeps the desktop pixel height, so a block image arrives stretched and an inline one runs
 * off the side. Clamping the width and letting the height follow it keeps both in proportion.
 *
 * Only the `style` value is read and rewritten, never the surrounding attributes, so `max-width:100%`
 * sitting in `alt` text cannot be mistaken for a clamp already being present. The stale `height`
 * attribute is dropped alongside, because Outlook's Word engine sizes an image from the attribute and
 * would otherwise keep the desktop height the style just gave up.
 *
 * Every image is treated alike, the `logo` node included. `height:auto` is a no-op on a square source
 * - it stays square at any width - so the only render this changes is one where a non-square asset
 * was being squashed into a fixed box, which is the distortion this exists to remove. Trying instead
 * to recognise a logo by its square CSS was tried and dropped: the signature missed a logo whose
 * declarations were reordered and wrongly claimed any square photo sized in CSS alone.
 */
export const withResponsiveImages = (html: string): string =>
  html.replace(IMAGE_TAG, (tag) => {
    const styleAttribute = tag.match(IMAGE_STYLE_ATTRIBUTE);
    const styled = styleAttribute === null
      ? tag.replace(IMAGE_TAG_OPENING, `<img style="${RESPONSIVE_STYLE}"`)
      : tag.replace(
        IMAGE_STYLE_ATTRIBUTE,
        (_match, prefix, quote, declarations) => `${prefix}${quote}${withResponsiveStyle(declarations)}${quote}`,
      );

    return styled.replace(FIXED_HEIGHT_ATTRIBUTE, '');
  });
