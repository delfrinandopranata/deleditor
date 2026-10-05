import type { JSONContent } from '@tiptap/core';

import type { HTMLElement as Element, Node as ChildNode } from 'node-html-parser';
import { NodeType, parse } from 'node-html-parser';

import { DocMarkType, DocNodeType, EMPTY_DOC, isConditionalCapableNode } from './email';

enum HtmlTag {
  Anchor = 'A',
  Blockquote = 'BLOCKQUOTE',
  Bold = 'B',
  Code = 'CODE',
  Delete = 'DEL',
  Div = 'DIV',
  Emphasis = 'EM',
  Heading1 = 'H1',
  Heading2 = 'H2',
  Heading3 = 'H3',
  HorizontalRule = 'HR',
  Image = 'IMG',
  Italic = 'I',
  LineBreak = 'BR',
  ListItem = 'LI',
  Mark = 'MARK',
  OrderedList = 'OL',
  Paragraph = 'P',
  Span = 'SPAN',
  Strikethrough = 'S',
  Strong = 'STRONG',
  Table = 'TABLE',
  TableBody = 'TBODY',
  TableCell = 'TD',
  TableHead = 'THEAD',
  TableHeaderCell = 'TH',
  TableRow = 'TR',
  Underline = 'U',
  UnorderedList = 'UL',
}

enum HtmlAttribute {
  Align = 'align',
  Alt = 'alt',
  Colspan = 'colspan',
  Height = 'height',
  Href = 'href',
  Rowspan = 'rowspan',
  Source = 'src',
  Style = 'style',
  Title = 'title',
  Width = 'width',
}

/** CSS declaration names this converter recognises when they appear in a `style` attribute. */
enum StyleProperty {
  BackgroundColor = 'background-color',
  FontSize = 'font-size',
  LineHeight = 'line-height',
  TextAlign = 'text-align',
  TextTransform = 'text-transform',
}

/** The parser matches a selector's tag name case-insensitively only when it is written lower case. */
const selectorOf = (tag: HtmlTag): string => tag.toLowerCase();

type Marks = NonNullable<JSONContent['marks']>;
type Mark = Marks[number];

const STYLE_DECLARATION_SEPARATOR = ';';
const STYLE_ASSIGNMENT_SEPARATOR = ':';

/**
 * `key: value` pairs from an inline `style` attribute, lower-cased on the property name only - the
 * value is left exactly as written, since each caller applies its own allow-list and, where needed, its
 * own value normalisation.
 */
export const parseStyleDeclarations = (style: string): Record<string, string> => Object.fromEntries(
  style.split(STYLE_DECLARATION_SEPARATOR)
    .map((declaration) => declaration.split(STYLE_ASSIGNMENT_SEPARATOR))
    .filter((parts) => !!parts[0]?.trim() && parts.length > 1)
    .map(([property, ...rest]) => [property.trim().toLowerCase(), rest.join(STYLE_ASSIGNMENT_SEPARATOR).trim()])
    .filter(([, value]) => !!value),
);

const HTML_CODE_BLOCK_ACTIVE_TAB = 'code';
const HTML_CODE_BLOCK_SHOW_IF_KEY = '';
const IMAGE_SIZE_AUTO = 'auto';
const IMAGE_ALIGNMENT = 'center';
const DOCUMENT_STYLING_SELECTOR = 'title, meta, base, style, link';

const COLLAPSIBLE_WHITESPACE = /[ \t\r\n\f]+/g;
const LEADING_WHITESPACE = /^[ \t\r\n\f]+/;
const TRAILING_WHITESPACE = /[ \t\r\n\f]+$/;
const HANDLEBARS_UNSUPPORTED_HELPER = /\{\{\s*(?:#each|\/each|else)/;
const HANDLEBARS_IF_MARKER = /\{\{\s*(?:#if\s*([^{}]*?)|\/if)\s*\}\}/g;
const HANDLEBARS_IF_CLOSE = '{{/if}}';

/**
 * `style` and `align` are handled separately below - they are only SOMETIMES presentational,
 * depending on what they carry.
 */
const PRESENTATIONAL_ATTRIBUTES = ['style', 'align', 'valign', 'bgcolor', 'background'];

/** The two `PRESENTATIONAL_ATTRIBUTES` entries this converter can read a value out of; every other
 * entry blocks conversion outright, whatever it holds. */
const ALWAYS_BLOCKING_ATTRIBUTES = PRESENTATIONAL_ATTRIBUTES.filter(
  (name) => name !== HtmlAttribute.Style && name !== HtmlAttribute.Align,
);

const MAPPABLE_TAGS = new Set<string>(Object.values(HtmlTag));

const BLOCK_TAGS = new Set<string>([
  HtmlTag.Blockquote,
  HtmlTag.Div,
  HtmlTag.Heading1,
  HtmlTag.Heading2,
  HtmlTag.Heading3,
  HtmlTag.HorizontalRule,
  HtmlTag.ListItem,
  HtmlTag.OrderedList,
  HtmlTag.Paragraph,
  HtmlTag.Table,
  HtmlTag.UnorderedList,
]);

/** `<p>`/`<h1-3>` are the only elements line height and text alignment put attributes on. */
const BLOCK_STYLE_TAGS = new Set<string>([HtmlTag.Paragraph, HtmlTag.Heading1, HtmlTag.Heading2, HtmlTag.Heading3]);

/** The elements a run of inline text carries its marks on - font size and highlight read a
 * `<span>`/`<mark>`'s own `style`, never a block's. */
const INLINE_STYLE_TAGS = new Set<string>([HtmlTag.Span, HtmlTag.Mark]);

const TEXT_ALIGN_VALUES = new Set(['left', 'center', 'right', 'justify']);

/** Recognised so a `text-transform` declaration never forces the block raw, but the capitalise control
 * stores no attribute or mark at all - it rewrites the selected text in place at apply time, so the
 * transformed characters are already what the stored text holds. There is no shape to carry the
 * declaration onto, so it is dropped rather than invented. */
const TEXT_TRANSFORM_VALUES = new Set(['uppercase', 'lowercase', 'capitalize']);

/** The style declarations `element`'s own position can carry onto a document node or mark. */
const recognisedStyleProperties = (element: Element): Set<string> => {
  if (BLOCK_STYLE_TAGS.has(element.tagName)) return new Set([StyleProperty.LineHeight, StyleProperty.TextAlign]);
  if (INLINE_STYLE_TAGS.has(element.tagName)) {
    return new Set([StyleProperty.FontSize, StyleProperty.BackgroundColor, StyleProperty.TextTransform]);
  }

  return new Set();
};

/** `text-align`/`align` and `text-transform` are closed keyword sets, so a value in either wins by
 * its letters, not its case - `<p align="CENTER">` (valid HTML, common from a Word/Outlook paste)
 * recognises the same as `center`. Never applied to a colour, URL or font family. */
const normaliseKeywordValue = (property: string, value: string): string =>
  property === StyleProperty.TextAlign || property === StyleProperty.TextTransform
    ? value.trim().toLowerCase()
    : value;

const isRecognisedStyleValue = (property: string, value: string): boolean => {
  const normalised = normaliseKeywordValue(property, value);

  if (property === StyleProperty.TextAlign) return TEXT_ALIGN_VALUES.has(normalised);
  if (property === StyleProperty.TextTransform) return TEXT_TRANSFORM_VALUES.has(normalised);

  return true;
};

/** True when every declaration in `element`'s `style` attribute (if any) is one this converter maps
 * at this element's own position, with a value it recognises. */
const hasOnlyRecognisedStyle = (element: Element): boolean => {
  const style = element.getAttribute(HtmlAttribute.Style);

  if (!style) return true;

  const recognised = recognisedStyleProperties(element);

  return Object.entries(parseStyleDeclarations(style))
    .every(([property, value]) => recognised.has(property) && isRecognisedStyleValue(property, value));
};

/** The legacy `align` attribute maps onto the same `textAlign` node attr as the `text-align` style -
 * only on the block elements that attr lives on, and only for a value TipTap's `TextAlign` accepts. */
const hasOnlyRecognisedAlign = (element: Element): boolean => {
  const align = element.getAttribute(HtmlAttribute.Align);

  if (!align) return true;

  const normalisedAlign = normaliseKeywordValue(StyleProperty.TextAlign, align);

  return BLOCK_STYLE_TAGS.has(element.tagName) && TEXT_ALIGN_VALUES.has(normalisedAlign);
};

const TABLE_TAGS = new Set<string>([
  HtmlTag.Table,
  HtmlTag.TableHead,
  HtmlTag.TableBody,
  HtmlTag.TableRow,
  HtmlTag.TableHeaderCell,
  HtmlTag.TableCell,
]);

const TABLE_CELL_TAGS = new Set<string>([HtmlTag.TableHeaderCell, HtmlTag.TableCell]);

/** `colspan`/`rowspan` are the only attributes the tiptap table cell nodes carry - anything else
 * (a layout `width`, a `role`) has no faithful equivalent. */
const TABLE_CELL_ALLOWED_ATTRIBUTES = new Set<string>([HtmlAttribute.Colspan, HtmlAttribute.Rowspan]);
const POSITIVE_INTEGER = /^[1-9]\d*$/;

/** `<table>`/`<thead>`/`<tbody>`/`<tr>` carry no attribute the table extensions read; a cell may
 * carry only a valid `colspan`/`rowspan`. */
const hasOnlyRecognisedTableAttributes = (element: Element): boolean => {
  if (!TABLE_TAGS.has(element.tagName)) return true;

  const allowed = TABLE_CELL_TAGS.has(element.tagName) ? TABLE_CELL_ALLOWED_ATTRIBUTES : new Set<string>();

  return Object.entries(element.attributes).every(
    ([name, value]) => allowed.has(name.toLowerCase()) && POSITIVE_INTEGER.test(value),
  );
};

/** Tiptap's table schema has no node for a table nested inside a cell - the whole outer table stays
 * raw rather than silently dropping the inner one. */
const hasNestedTable = (element: Element): boolean =>
  element.tagName === HtmlTag.Table && !!element.querySelector(selectorOf(HtmlTag.Table));

const HEADING_LEVEL_BY_TAG: Record<string, number> = {
  [HtmlTag.Heading1]: 1,
  [HtmlTag.Heading2]: 2,
  [HtmlTag.Heading3]: 3,
};

const LIST_TYPE_BY_TAG: Record<string, DocNodeType> = {
  [HtmlTag.UnorderedList]: DocNodeType.BulletList,
  [HtmlTag.OrderedList]: DocNodeType.OrderedList,
};

const MARK_BY_TAG: Record<string, DocMarkType> = {
  [HtmlTag.Bold]: DocMarkType.Bold,
  [HtmlTag.Code]: DocMarkType.Code,
  [HtmlTag.Delete]: DocMarkType.Strike,
  [HtmlTag.Emphasis]: DocMarkType.Italic,
  [HtmlTag.Italic]: DocMarkType.Italic,
  [HtmlTag.Strikethrough]: DocMarkType.Strike,
  [HtmlTag.Strong]: DocMarkType.Bold,
  [HtmlTag.Underline]: DocMarkType.Underline,
};

/** Raw HTML kept verbatim — the renderer inlines its CSS and writes the markup straight out. */
const htmlCodeBlockNode = (html: string): JSONContent => ({
  type: DocNodeType.HtmlCodeBlock,
  attrs: { activeTab: HTML_CODE_BLOCK_ACTIVE_TAB, showIfKey: HTML_CODE_BLOCK_SHOW_IF_KEY },
  content: [{ type: DocNodeType.Text, text: html }],
});

const emptyParagraphNode = (): JSONContent => ({ type: DocNodeType.Paragraph });

const textNode = (text: string, marks: Marks): JSONContent => ({
  type: DocNodeType.Text,
  text,
  ...marks.length ? { marks } : {},
});

const imageNode = (element: Element): JSONContent => ({
  type: DocNodeType.Image,
  attrs: {
    src: element.getAttribute(HtmlAttribute.Source) ?? '',
    alt: element.getAttribute(HtmlAttribute.Alt) ?? null,
    title: element.getAttribute(HtmlAttribute.Title) ?? null,
    width: element.getAttribute(HtmlAttribute.Width) ?? IMAGE_SIZE_AUTO,
    height: element.getAttribute(HtmlAttribute.Height) ?? IMAGE_SIZE_AUTO,
    alignment: IMAGE_ALIGNMENT,
  },
});

const isTextNode = (node: ChildNode): boolean => node.nodeType === NodeType.TEXT_NODE;

const isElementNode = (node: ChildNode): boolean => node.nodeType === NodeType.ELEMENT_NODE;

const isBlankTextNode = (node: ChildNode): boolean => isTextNode(node) && !(node.textContent ?? '').trim();

const meaningfulChildNodes = (element: Element): ChildNode[] =>
  Array.from(element.childNodes).filter((node) => !isBlankTextNode(node));

const collapseWhitespace = (text: string): string => text.replace(COLLAPSIBLE_WHITESPACE, ' ');

const serialiseNode = (node: ChildNode): string => {
  const text = node.textContent ?? '';

  return node.nodeType === NodeType.COMMENT_NODE ? `<!--${text}-->` : text;
};

const hasBlockingAttribute = (element: Element): boolean => {
  if (ALWAYS_BLOCKING_ATTRIBUTES.some((name) => !!element.getAttribute(name))) return true;
  if (!hasOnlyRecognisedAlign(element)) return true;
  if (!hasOnlyRecognisedStyle(element)) return true;
  if (!hasOnlyRecognisedTableAttributes(element)) return true;

  return hasNestedTable(element);
};

/** A subtree is convertible only when every tag, attribute and node kind in it has a faithful equivalent in the document. */
const isConvertibleNode = (node: ChildNode): boolean => {
  if (isTextNode(node)) return true;

  if (!isElementNode(node)) return false;

  const element = node as Element;

  if (!MAPPABLE_TAGS.has(element.tagName)) return false;

  if (hasBlockingAttribute(element)) return false;

  return Array.from(element.childNodes).every(isConvertibleNode);
};

/** A later (inner) mark of the same type REPLACES an earlier (outer) one when it carries its own
 * value - CSS precedence, since marks accumulate outer-to-inner as the tree is walked. A valueless
 * mark (bold, italic, ...) still only applies once, so a duplicate is dropped exactly as before. */
const withMark = (marks: Marks, mark: Mark): Marks => {
  const hasValue = !!mark.attrs && Object.keys(mark.attrs).length > 0;
  const index = marks.findIndex((existing) => existing.type === mark.type);

  if (index === -1) return [...marks, mark];
  if (!hasValue) return marks;

  return [...marks.slice(0, index), mark, ...marks.slice(index + 1)];
};

/** `font-size`/`background-color` on a `<span>`/`<mark>` - the shapes the font-size and highlight
 * controls read - carried onto the `textStyle`/`highlight` marks. `text-transform` is recognised but has no
 * mark to carry (see {@link TEXT_TRANSFORM_VALUES}), so it contributes nothing here. A bare `<mark>`
 * with no `background-color` still carries a Highlight mark with no colour - the highlight
 * extension's own default is `color: null`, which renders no `background-color` either. */
const inlineStyleMarks = (element: Element, marks: Marks): Marks => {
  const declarations = parseStyleDeclarations(element.getAttribute(HtmlAttribute.Style) ?? '');
  const fontSize = declarations[StyleProperty.FontSize];
  const color = declarations[StyleProperty.BackgroundColor];
  const withFontSize = fontSize ? withMark(marks, { type: DocMarkType.TextStyle, attrs: { fontSize } }) : marks;
  const highlightMark: Mark | null = color
    ? { type: DocMarkType.Highlight, attrs: { color } }
    : element.tagName === HtmlTag.Mark ? { type: DocMarkType.Highlight } : null;

  return highlightMark ? withMark(withFontSize, highlightMark) : withFontSize;
};

/** `line-height`/`text-align` (or the legacy `align` attribute) on the `<p>`/`<h1-3>` itself - the
 * shapes line height and text alignment read - as node attrs, or `null` when neither is present. */
const blockStyleAttrs = (element: Element): { lineHeight?: string; textAlign?: string } | null => {
  const declarations = parseStyleDeclarations(element.getAttribute(HtmlAttribute.Style) ?? '');
  const lineHeight = declarations[StyleProperty.LineHeight];
  const rawTextAlign = declarations[StyleProperty.TextAlign] ?? element.getAttribute(HtmlAttribute.Align) ?? undefined;
  const textAlign = rawTextAlign ? normaliseKeywordValue(StyleProperty.TextAlign, rawTextAlign) : undefined;
  const attrs = { ...lineHeight ? { lineHeight } : {}, ...textAlign ? { textAlign } : {} };

  return Object.keys(attrs).length ? attrs : null;
};

const convertInlineChildren = (element: Element, marks: Marks): JSONContent[] =>
  Array.from(element.childNodes).flatMap((child) => convertInlineNode(child, marks));

const convertInlineNode = (node: ChildNode, marks: Marks): JSONContent[] => {
  if (isTextNode(node)) {
    const text = collapseWhitespace(node.textContent ?? '');

    return text ? [textNode(text, marks)] : [];
  }

  if (!isElementNode(node)) return [];

  const element = node as Element;
  const mark = MARK_BY_TAG[element.tagName];

  if (mark) return convertInlineChildren(element, withMark(marks, { type: mark }));

  if (element.tagName === HtmlTag.LineBreak) return [{ type: DocNodeType.HardBreak }];

  if (element.tagName === HtmlTag.Anchor) {
    const href = element.getAttribute(HtmlAttribute.Href);
    const linkMark: Mark = { type: DocMarkType.Link, attrs: { href: href ?? null } };

    return convertInlineChildren(element, href ? withMark(marks, linkMark) : marks);
  }

  if (INLINE_STYLE_TAGS.has(element.tagName)) return convertInlineChildren(element, inlineStyleMarks(element, marks));

  return convertInlineChildren(element, marks);
};

const trimInlineEdges = (nodes: JSONContent[]): JSONContent[] => nodes
  .map((node, index) => {
    if (node.type !== DocNodeType.Text || typeof node.text !== 'string') return node;

    const withoutLeading = index === 0 ? node.text.replace(LEADING_WHITESPACE, '') : node.text;
    const text = index === nodes.length - 1 ? withoutLeading.replace(TRAILING_WHITESPACE, '') : withoutLeading;

    return { ...node, text };
  })
  .filter((node) => node.type !== DocNodeType.Text || !!node.text);

const inlineContent = (element: Element): JSONContent[] =>
  trimInlineEdges(convertInlineNode(element, []));

const inlineChildrenContent = (element: Element): JSONContent[] =>
  trimInlineEdges(convertInlineChildren(element, []));

const isStandaloneImage = (element: Element): boolean => {
  const children = meaningfulChildNodes(element);
  const [only] = children;

  return children.length === 1 && isElementNode(only) && (only as Element).tagName === HtmlTag.Image;
};

const hasBlockChildren = (element: Element): boolean =>
  Array.from(element.children).some((child) => BLOCK_TAGS.has(child.tagName));

const rawBlocks = (element: Element): JSONContent[] => [htmlCodeBlockNode(element.outerHTML)];

/**
 * Block-level children of a wrapper, or null when the wrapper has to stay raw. An image sharing a line with
 * other inline content has no faithful equivalent in the document, and neither does a level whose own `{{#if}}` markers
 * cannot be paired — the wrapper is preserved whole rather than being split across nodes.
 */
const childBlocks = (element: Element): JSONContent[] | null => {
  if (isStandaloneImage(element)) return [imageNode(meaningfulChildNodes(element)[0] as Element)];

  if (hasBlockChildren(element)) return levelBlocks(Array.from(element.childNodes));

  if (element.querySelector(selectorOf(HtmlTag.Image))) return rawBlocks(element);

  const content = inlineContent(element);

  return content.length ? [{ type: DocNodeType.Paragraph, content }] : [];
};

const paragraphBlocks = (element: Element): JSONContent[] => {
  const content = childBlocks(element);

  if (content === null) return rawBlocks(element);

  const attrs = blockStyleAttrs(element);

  if (!content.length) return [attrs ? { type: DocNodeType.Paragraph, attrs } : emptyParagraphNode()];

  // Attrs belong to the `<p>` itself, which only still exists as ONE node when it settled into a
  // single plain paragraph - a `<p>` that split (a standalone image, nested blocks) has no single
  // node left to carry them, so it is left as `childBlocks` produced it.
  if (attrs && content.length === 1 && content[0].type === DocNodeType.Paragraph) {
    return [{ ...content[0], attrs: { ...content[0].attrs, ...attrs } }];
  }

  return content;
};

const headingBlocks = (element: Element): JSONContent[] => {
  if (element.querySelector(selectorOf(HtmlTag.Image))) return rawBlocks(element);

  const content = inlineChildrenContent(element);
  const attrs = { level: HEADING_LEVEL_BY_TAG[element.tagName], ...blockStyleAttrs(element) };

  return [{ type: DocNodeType.Heading, attrs, ...content.length ? { content } : {} }];
};

/** `colspan`/`rowspan` are validated positive integers by the time this runs - `hasBlockingAttribute`
 * already rejected anything else. */
const tableCellAttrs = (element: Element): { colspan: number; rowspan: number } => ({
  colspan: Number(element.getAttribute(HtmlAttribute.Colspan)) || 1,
  rowspan: Number(element.getAttribute(HtmlAttribute.Rowspan)) || 1,
});

const tableCellNode = (element: Element): JSONContent => {
  const content = childBlocks(element);
  // `null` means unconvertible - fall back to the raw block like `paragraphBlocks`/`blockquoteBlocks`/
  // `listItemNode` do, rather than conflating it with a genuinely empty cell.
  const cellContent = content === null ? rawBlocks(element) : content.length ? content : [emptyParagraphNode()];

  return {
    type: element.tagName === HtmlTag.TableHeaderCell ? DocNodeType.TableHeader : DocNodeType.TableCell,
    attrs: tableCellAttrs(element),
    content: cellContent,
  };
};

const tableRowNode = (element: Element): JSONContent => ({
  type: DocNodeType.TableRow,
  content: meaningfulChildNodes(element)
    .filter((node): node is Element => isElementNode(node) && TABLE_CELL_TAGS.has((node as Element).tagName))
    .map((cell) => tableCellNode(cell)),
});

/** `<thead>`/`<tbody>` are structural only - tiptap's table has no node for them, so their `<tr>`
 * children flatten straight onto the table. Safe to search the whole subtree: `hasBlockingAttribute`
 * already routed a table nested in one of its own cells to the raw fallback before this runs. */
const tableBlocks = (element: Element): JSONContent[] => {
  const rows = Array.from(element.querySelectorAll(selectorOf(HtmlTag.TableRow))).map((row) => tableRowNode(row));

  return rows.length ? [{ type: DocNodeType.Table, content: rows }] : [];
};

const listItemNode = (element: Element): JSONContent | null => {
  const content = childBlocks(element);

  if (content === null) return null;

  return { type: DocNodeType.ListItem, content: content.length ? content : [emptyParagraphNode()] };
};

const listItemBlocks = (element: Element): JSONContent[] => {
  const item = listItemNode(element);

  return item === null ? rawBlocks(element) : [item];
};

const isListItemElement = (node: ChildNode): boolean =>
  isElementNode(node) && (node as Element).tagName === HtmlTag.ListItem;

const listNodes = (element: Element): JSONContent[] => {
  const children = meaningfulChildNodes(element);

  if (!children.every(isListItemElement)) return rawBlocks(element);

  if (!children.length) return [];

  const items = children
    .map((child) => listItemNode(child as Element))
    .filter((item): item is JSONContent => item !== null);

  if (items.length !== children.length) return rawBlocks(element);

  return [{ type: LIST_TYPE_BY_TAG[element.tagName], content: items }];
};

const blockquoteBlocks = (element: Element): JSONContent[] => {
  const content = childBlocks(element);

  if (content === null) return rawBlocks(element);

  return [{ type: DocNodeType.Blockquote, content: content.length ? content : [emptyParagraphNode()] }];
};

const convertBlockElement = (element: Element): JSONContent[] => {
  if (!isConvertibleNode(element)) return rawBlocks(element);

  switch (element.tagName) {
    case HtmlTag.Paragraph:
      return paragraphBlocks(element);
    case HtmlTag.Heading1:
    case HtmlTag.Heading2:
    case HtmlTag.Heading3:
      return headingBlocks(element);
    case HtmlTag.UnorderedList:
    case HtmlTag.OrderedList:
      return listNodes(element);
    case HtmlTag.ListItem:
      return listItemBlocks(element);
    case HtmlTag.Blockquote:
      return blockquoteBlocks(element);
    case HtmlTag.HorizontalRule:
      return [{ type: DocNodeType.HorizontalRule }];
    case HtmlTag.LineBreak:
      return [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.HardBreak }] }];
    case HtmlTag.Image:
      return [imageNode(element)];
    case HtmlTag.Table:
      return tableBlocks(element);
    default:
      return childBlocks(element) ?? rawBlocks(element);
  }
};

const textBlocks = (raw: string): JSONContent[] => {
  const collapsed = collapseWhitespace(raw);
  const text = collapsed.replace(LEADING_WHITESPACE, '').replace(TRAILING_WHITESPACE, '');

  return text ? [{ type: DocNodeType.Paragraph, content: [textNode(text, [])] }] : [];
};

const convertBlockNode = (node: ChildNode): JSONContent[] => {
  if (isTextNode(node)) return textBlocks(node.textContent ?? '');

  if (isElementNode(node)) return convertBlockElement(node as Element);

  return [htmlCodeBlockNode(serialiseNode(node))];
};

/**
 * Document-level markup cannot survive a per-block walk: `<title>`/`<meta>`/`<base>`, stylesheets, a
 * non-empty `<head>`, or a comment ahead of all content.
 *
 * `parse` does not build an html/head/body tree the way a browser does, so these are looked for directly
 * rather than read off `document.head`. A comment is "outside" only while nothing but comments and blank
 * text precedes it - after that it sits among the body's blocks and becomes a raw block of its own.
 */
const isWholeDocumentContent = (root: Element): boolean => {
  const head = root.querySelector('head');
  const hasHeadContent = !!head && meaningfulChildNodes(head).length > 0;
  const firstContent = root.childNodes.find((node) => !isBlankTextNode(node));
  const hasOuterComment = !!firstContent && firstContent.nodeType === NodeType.COMMENT_NODE;

  return hasHeadContent || hasOuterComment || !!root.querySelector(DOCUMENT_STYLING_SELECTOR);
};

/** The nodes a browser would put in `<body>`: unwrapped from `<body>`, or from `<html>` less its `<head>`. */
const bodyNodes = (root: Element): ChildNode[] => {
  const body = root.querySelector('body');

  if (body) return body.childNodes;

  const html = root.querySelector('html');

  return html ? html.childNodes.filter((node) => !(isElementNode(node) && (node as Element).tagName === 'HEAD')) : root.childNodes;
};

const rawDocument = (html: string): JSONContent => ({
  type: DocNodeType.Doc,
  content: [htmlCodeBlockNode(html)],
});

enum ConditionalTokenKind {
  Open = 'open',
  Close = 'close',
  Node = 'node',
  Text = 'text',
}

interface IConditionalToken {
  kind: ConditionalTokenKind;
  key?: string;
  node?: ChildNode;
  text?: string;
}

/**
 * One level of the walk: the blocks already settled at that level, plus the tokens collected since a
 * `{{#if}}` opened — `depth` counts the opens still to be closed, so a nested pair ends its own region
 * rather than the outer one.
 */
interface IRegionWalk {
  blocks: JSONContent[];
  key: string | null;
  depth: number;
  region: IConditionalToken[];
  isBroken: boolean;
}

const EMPTY_REGION_WALK: IRegionWalk = { blocks: [], key: null, depth: 0, region: [], isBroken: false };

const markerToken = (match: RegExpMatchArray): IConditionalToken =>
  match[1] === undefined
    ? { kind: ConditionalTokenKind.Close }
    : { kind: ConditionalTokenKind.Open, key: match[1].trim() };

/** Splits a text node into the `{{#if}}`/`{{/if}}` markers it carries and the copy between them. */
const markerTokens = (raw: string): IConditionalToken[] => {
  const matches = Array.from(raw.matchAll(HANDLEBARS_IF_MARKER));
  const split = matches.reduce(
    (acc, match) => {
      const before = raw.slice(acc.index, match.index);
      const leading = before.trim() ? [{ kind: ConditionalTokenKind.Text, text: before }] : [];

      return {
        tokens: [...acc.tokens, ...leading, markerToken(match)],
        index: (match.index ?? 0) + match[0].length,
      };
    },
    { tokens: [] as IConditionalToken[], index: 0 },
  );
  const trailing = raw.slice(split.index);

  return trailing.trim()
    ? [...split.tokens, { kind: ConditionalTokenKind.Text, text: trailing }]
    : split.tokens;
};

const nodeTokens = (node: ChildNode): IConditionalToken[] => isTextNode(node)
  ? markerTokens(node.textContent ?? '')
  : [{ kind: ConditionalTokenKind.Node, node }];

const withShowIfKey = (node: JSONContent, showIfKey: string): JSONContent => ({
  ...node,
  attrs: { ...node.attrs, showIfKey },
});

const openMarker = (key: string): string => `{{#if ${key}}}`;

const nodeSource = (node: ChildNode): string =>
  isElementNode(node) ? (node as Element).outerHTML : serialiseNode(node);

/** The HTML a token was read from, so a region that cannot be lifted is kept exactly as the author wrote it. */
const tokenSource = (token: IConditionalToken): string => {
  switch (token.kind) {
    case ConditionalTokenKind.Open:
      return openMarker(token.key ?? '');
    case ConditionalTokenKind.Close:
      return HANDLEBARS_IF_CLOSE;
    case ConditionalTokenKind.Text:
      return token.text ?? '';
    default:
      return nodeSource(token.node as ChildNode);
  }
};

const tokenBlocks = (token: IConditionalToken): JSONContent[] => token.kind === ConditionalTokenKind.Text
  ? textBlocks(token.text ?? '')
  : convertBlockNode(token.node as ChildNode);

const isMarkerToken = (token: IConditionalToken): boolean =>
  token.kind === ConditionalTokenKind.Open || token.kind === ConditionalTokenKind.Close;

/**
 * What a closing `{{/if}}` settles, by the same rule the exporter brackets by: a run of sibling blocks that
 * can each carry the marker back out becomes a `showIfKey` on every block in the run. Anything else — a
 * nested pair, an empty run, a block that would lose the marker at render time — is kept verbatim as ONE
 * raw block, so an unreadable region costs its own editability and nothing else in the document.
 */
const settledRegion = (key: string, region: IConditionalToken[]): JSONContent[] => {
  const blocks = region.some(isMarkerToken) ? [] : region.flatMap(tokenBlocks);

  if (!blocks.length || !blocks.every(isConditionalCapableNode)) {
    const source = `${openMarker(key)}${region.map(tokenSource).join('')}${HANDLEBARS_IF_CLOSE}`;

    return [htmlCodeBlockNode(source)];
  }

  return blocks.map((block) => withShowIfKey(block, key));
};

const openedWalk = (walk: IRegionWalk, token: IConditionalToken): IRegionWalk => {
  if (!token.key) return { ...walk, isBroken: true };

  return walk.key === null
    ? { ...walk, key: token.key, depth: 1, region: [] }
    : { ...walk, depth: walk.depth + 1, region: [...walk.region, token] };
};

const closedWalk = (walk: IRegionWalk, token: IConditionalToken): IRegionWalk => {
  if (walk.key === null) return { ...walk, isBroken: true };

  if (walk.depth > 1) return { ...walk, depth: walk.depth - 1, region: [...walk.region, token] };

  return {
    ...walk,
    blocks: [...walk.blocks, ...settledRegion(walk.key, walk.region)],
    key: null,
    depth: 0,
    region: [],
  };
};

const appendToken = (walk: IRegionWalk, token: IConditionalToken): IRegionWalk => {
  if (walk.isBroken) return walk;

  switch (token.kind) {
    case ConditionalTokenKind.Open:
      return openedWalk(walk, token);
    case ConditionalTokenKind.Close:
      return closedWalk(walk, token);
    default:
      return walk.key === null
        ? { ...walk, blocks: [...walk.blocks, ...tokenBlocks(token)] }
        : { ...walk, region: [...walk.region, token] };
  }
};

/**
 * The blocks one level of sibling nodes converts to, with every `{{#if}}` region standing BETWEEN those
 * siblings resolved — or null when the markers at that level cannot be paired at all, an unbalanced or
 * unkeyed pair. The exporter brackets a region among the siblings of whatever node holds it, so this is
 * applied at every level rather than only at the document's top level.
 */
const levelBlocks = (nodes: ChildNode[]): JSONContent[] | null => {
  const walk = nodes.flatMap(nodeTokens).reduce(appendToken, EMPTY_REGION_WALK);

  return walk.isBroken || walk.key !== null ? null : walk.blocks;
};

/**
 * Converts stored email HTML into the document the editor loads.
 * Constructs without a faithful equivalent in the document — stylesheets, unknown tags, a nested or
 * attribute-carrying table, inline styling this module does not recognise — are preserved verbatim
 * in an `htmlCodeBlock` rather than approximated or dropped. A plain `<table>` and the `font-size`/
 * `background-color`/`line-height`/`text-align`/`text-transform` declarations the formatting
 * extensions emit ARE recognised and mapped natively.
 *
 * A `{{#if}}` pair sitting BETWEEN sibling blocks becomes a `showIfKey` on the blocks it encloses, so they
 * stay editable — at whatever level those siblings sit, which is the same level the exporter brackets at.
 * One sitting INSIDE a block stays literal text, because moving it onto its own line would change where the
 * condition applies. A pair that cannot be lifted keeps its own region raw; only markers that cannot be
 * paired at the document's top level take the whole document raw. Every other block helper still takes the
 * whole document raw. Plain `{{namespace.key}}` substitutions carry no pairing and stay natively mapped.
 *
 * Parses with `node-html-parser`, so it runs on a server as well as in a browser.
 */
export const htmlToDoc = (html: string): JSONContent => {
  const trimmed = html?.trim() ?? '';

  if (!trimmed) return EMPTY_DOC;

  if (HANDLEBARS_UNSUPPORTED_HELPER.test(trimmed)) return rawDocument(trimmed);

  const root = parse(trimmed, { comment: true });

  if (isWholeDocumentContent(root)) return rawDocument(trimmed);

  const content = levelBlocks(bodyNodes(root));

  if (content === null) return rawDocument(trimmed);

  return content.length ? { type: DocNodeType.Doc, content } : EMPTY_DOC;
};
