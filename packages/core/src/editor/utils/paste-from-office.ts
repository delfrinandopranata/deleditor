/**
 * Cleans the HTML Word and Outlook put on the clipboard so Tiptap's own parse rules can read it.
 *
 * What the raw clipboard carries that Tiptap cannot use: `mso-*` styles and `MsoNormal` classes, `<o:p>`
 * placeholders, `<![if !supportLists]>` conditional markers, a `<style>` block of Word's class rules, and -
 * the one that loses structure - lists written as ordinary `<p class="MsoListParagraph">` paragraphs with a
 * typed "1." or bullet glyph in front. Headings, bold, italic, links and tables arrive as plain HTML and only
 * need the noise stripped.
 */

const OFFICE_MARKER = /urn:schemas-microsoft-com:office|class=["']?Mso|mso-[a-z-]+\s*:/i;

/** Style properties worth keeping; every other declaration (fonts, sizes, margins, `mso-*`) is Word's layout, not the author's emphasis. */
const KEPT_STYLE_PROPERTIES = ['font-weight', 'font-style', 'text-decoration', 'text-decoration-line'];

const KEPT_ATTRIBUTES = ['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'style'];

const REMOVED_TAGS = ['style', 'meta', 'link', 'script', 'xml', 'title', 'head'];

/** "1.", "a)", "iv." - a typed ordinal. Anything else ("·", "o", "§", a Symbol glyph) is a bullet. */
const ORDINAL_MARKER = /^(\d+|[a-z]|[ivxlcdm]+)[.)]$/i;

const LIST_LEVEL = /level(\d+)/i;

interface IListParagraph {
  element: HTMLElement;
  level: number;
  isOrdered: boolean;
}

interface IOpenList {
  list: HTMLElement;
  level: number;
  isOrdered: boolean;
}

export const isOfficeHtml = (html: string): boolean => OFFICE_MARKER.test(html);

const isListParagraph = (element: Element): element is HTMLElement =>
  element.tagName === 'P' && /mso-list\s*:/i.test(element.getAttribute('style') ?? '');

/** Word's `mso-list:Ignore` span holds the typed bullet or ordinal; the declaration's case and spacing vary. */
const MARKER_STYLE = /mso-list\s*:/i;

/** A bullet or ordinal left as plain leading text when no marker span survived the clipboard. */
const LEADING_GLYPH =
  /^[\s\u00a0]*(?:[·•§▪■◦]|(?:\d+|[a-z])[.)](?=[\s\u00a0]|$)|o(?=[\s\u00a0]{2,}))[\s\u00a0]*/i;

const LEADING_BLANK = /^[\s\u00a0]+/;

const isBlank = (node: Node): boolean => !(node.textContent ?? '').replace(/[\s\u00a0]+/g, '') && !(node as Element).querySelector?.('img');

/**
 * Drops what Word leaves in front of the item text once the marker is gone: the `font:7.0pt` spacer span of
 * NBSPs, the emptied `supportLists` wrapper, and any leading whitespace inside the first text.
 */
const stripLeadingBlank = (parent: Node): void => {
  const first = parent.firstChild;

  if (!first) return;
  if (first.nodeType === Node.TEXT_NODE) {
    const trimmed = (first.nodeValue ?? '').replace(LEADING_BLANK, '');

    if (trimmed) {
      first.nodeValue = trimmed;
      return;
    }
    first.remove();
    return stripLeadingBlank(parent);
  }
  if (first.nodeType !== Node.ELEMENT_NODE) return;
  if (isBlank(first)) {
    first.remove();
    return stripLeadingBlank(parent);
  }
  stripLeadingBlank(first);
};

const toListParagraph = (element: HTMLElement): IListParagraph => {
  const markers = Array.from(element.querySelectorAll<HTMLElement>('span[style]')).filter((span) =>
    MARKER_STYLE.test(span.getAttribute('style') ?? ''));
  const textNode = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
  const leading = markers.length === 0 ? LEADING_GLYPH.exec(textNode?.nodeValue ?? '')?.[0] ?? '' : '';
  const markerText = (markers[0]?.textContent ?? leading).replace(/[\s\u00a0]+/g, '');
  const level = Number(LIST_LEVEL.exec(element.getAttribute('style') ?? '')?.[1] ?? 1);

  markers.map((marker) => marker.remove());

  if (leading && textNode) textNode.nodeValue = (textNode.nodeValue ?? '').slice(leading.length);

  stripLeadingBlank(element);

  return { element, level, isOrdered: ORDINAL_MARKER.test(markerText) };
};

/** Consecutive list paragraphs are one list; any other element between them ends the run. */
const groupRuns = (paragraphs: HTMLElement[]): HTMLElement[][] =>
  paragraphs.reduce<HTMLElement[][]>((runs, paragraph) => {
    const lastRun = runs[runs.length - 1];
    const previous = lastRun?.[lastRun.length - 1];

    return previous && previous.nextElementSibling === paragraph
      ? [...runs.slice(0, -1), [...lastRun, paragraph]]
      : [...runs, [paragraph]];
  }, []);

const createList = (doc: Document, isOrdered: boolean): HTMLElement => doc.createElement(isOrdered ? 'ol' : 'ul');

/**
 * Builds nested `ul`/`ol` for one run, then swaps them in where the paragraphs were. `open` is the chain of
 * lists currently being filled, outermost first with strictly rising levels. The DOM is mutated inside the
 * reduce on purpose: each step appends one item to a list the previous step left open.
 */
const convertRun = (doc: Document, run: HTMLElement[]): void => {
  const items = run.map(toListParagraph);
  const roots = doc.createDocumentFragment();

  items.reduce<IOpenList[]>((open, item) => {
    const ancestors = open.filter((entry) => entry.level <= item.level);
    const last = ancestors[ancestors.length - 1];
    const reused = last !== undefined && last.level === item.level && last.isOrdered === item.isOrdered ? last : null;
    const outer = reused ? ancestors : ancestors.filter((entry) => entry.level < item.level);
    const target: IOpenList = reused ?? { list: createList(doc, item.isOrdered), level: item.level, isOrdered: item.isOrdered };

    if (!reused) (outer[outer.length - 1]?.list.lastElementChild ?? roots).appendChild(target.list);

    const listItem = doc.createElement('li');

    listItem.innerHTML = item.element.innerHTML;
    target.list.appendChild(listItem);

    return reused ? outer : [...outer, target];
  }, []);

  run[0].before(roots);
  run.map((paragraph) => paragraph.remove());
};

/** Parsed by hand: a DOM `CSSStyleDeclaration` silently drops properties it does not know (`mso-*`). */
const parseStyle = (style: string): [string, string][] =>
  style
    .split(';')
    .map((declaration) => declaration.split(':'))
    .filter((parts) => parts.length >= 2)
    .map(([property, ...value]) => [property.trim().toLowerCase(), value.join(':').trim()]);

const keepStyleProperties = (element: HTMLElement): void => {
  const kept = parseStyle(element.getAttribute('style') ?? '')
    .filter(([property, value]) => KEPT_STYLE_PROPERTIES.includes(property) && value !== 'normal' && value !== 'none')
    .map(([property, value]) => `${property}: ${value}`)
    .join('; ');

  return kept ? element.setAttribute('style', kept) : element.removeAttribute('style');
};

const stripAttributes = (element: HTMLElement): void => {
  Array.from(element.attributes)
    .map((attribute) => attribute.name)
    .filter((name) => !KEPT_ATTRIBUTES.includes(name))
    .map((name) => element.removeAttribute(name));

  if (element.hasAttribute('style')) keepStyleProperties(element);
};

const isUnstyledSpan = (element: HTMLElement): boolean => element.tagName === 'SPAN' && element.attributes.length === 0;

const unwrap = (element: HTMLElement): void => {
  element.replaceWith(...Array.from(element.childNodes));
};

const collectComments = (node: Node): Comment[] =>
  Array.from(node.childNodes).flatMap((child) =>
    child.nodeType === Node.COMMENT_NODE ? [child as Comment] : collectComments(child));

/** Word writes a heading as `<h1 class=MsoHeading1>`; a document title is the only one it writes as a styled `<p>`. */
const WORD_HEADING_SELECTOR = 'p.MsoTitle';

const convertHeading = (doc: Document, element: HTMLElement): void => {
  const heading = doc.createElement('h1');

  heading.innerHTML = element.innerHTML;
  element.replaceWith(heading);
};

export const cleanOfficeHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const { body } = doc;

  // Comments carry Word's conditional markers (`<![if !supportLists]>`) and its `<!--[if gte mso 9]>` XML.
  collectComments(body).map((comment) => comment.remove());
  Array.from(body.querySelectorAll('*'))
    .filter((element) => element.tagName.toLowerCase() === 'o:p' || REMOVED_TAGS.includes(element.tagName.toLowerCase()))
    .map((element) => element.remove());

  Array.from(body.querySelectorAll<HTMLElement>(WORD_HEADING_SELECTOR)).map((element) => convertHeading(doc, element));
  groupRuns(Array.from(body.querySelectorAll('p')).filter(isListParagraph)).map((run) => convertRun(doc, run));

  Array.from(body.querySelectorAll<HTMLElement>('*')).map(stripAttributes);
  Array.from(body.querySelectorAll<HTMLElement>('span')).filter(isUnstyledSpan).map(unwrap);

  return body.innerHTML;
};
