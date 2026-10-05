import type { JSONContent } from '@tiptap/core';

import { hasRefusedScheme, normaliseDocLinks, normaliseHtmlLinks, withHttpsProtocol } from './links';

describe('withHttpsProtocol', () => {
  it.each([
    ['example.com', 'https://example.com'],
    ['  www.example.com/careers ', 'https://www.example.com/careers'],
    ['https://example.com', 'https://example.com'],
    ['http://example.com', 'http://example.com'],
    ['mailto:hello@example.com', 'mailto:hello@example.com'],
    ['tel:+6567911234', 'tel:+6567911234'],
    ['#section', '#section'],
    ['/careers', '/careers'],
    ['{{links.portal_url}}', '{{links.portal_url}}'],
    ['example.org/a', 'https://example.org/a'],
    ['hello@example.com', 'mailto:hello@example.com'],
    ['  hello@example.com ', 'mailto:hello@example.com'],
    ['example.org/a@b.co', 'https://example.org/a@b.co'],
    ['hello@example.com/careers', 'https://hello@example.com/careers'],
    ['en.wikipedia.org/wiki/Python_(programming_language)', 'https://en.wikipedia.org/wiki/Python_(programming_language)'],
  ])('%s -> %s', (input, expected) => {
    expect(withHttpsProtocol(input)).toBe(expected);
  });

  it('leaves an empty value empty', () => {
    expect(withHttpsProtocol('')).toBe('');
  });

  it.each(['javascript:alert(1)', 'java\tscript:alert(1)', 'javascriptalert(1)', 'two words'])(
    'never turns "%s" into an https link',
    (input) => {
      expect(withHttpsProtocol(input)).not.toMatch(/^https:\/\//);
    },
  );
});

describe('hasRefusedScheme', () => {
  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x'])(
    'refuses %s',
    (value) => {
      expect(hasRefusedScheme(value)).toBe(true);
    },
  );

  it.each(['https://a.co', 'http://a.co', 'mailto:a@b.co', 'tel:+65', 'example.org/a', '#top', '/x', '', null, undefined])(
    'allows %s',
    (value) => {
      expect(hasRefusedScheme(value)).toBe(false);
    },
  );
});

describe('normaliseDocLinks', () => {
  const doc: JSONContent = {
    type: 'doc',
    content: [
      { type: 'image', attrs: { src: 'a.png', externalLink: 'example.com', isExternalLinkVariable: false } },
      { type: 'image', attrs: { src: 'b.png', externalLink: 'links.portal', isExternalLinkVariable: true } },
      { type: 'button', attrs: { text: 'Go', url: 'example.com', isUrlVariable: false } },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'hi', marks: [{ type: 'link', attrs: { href: 'example.com/x' } }] }],
      },
    ],
  };

  it('prefixes a bare image link, button url and text link', () => {
    const out = normaliseDocLinks(doc);

    expect(out.content?.[0].attrs?.externalLink).toBe('https://example.com');
    expect(out.content?.[2].attrs?.url).toBe('https://example.com');
    expect(out.content?.[3].content?.[0].marks?.[0].attrs?.href).toBe('https://example.com/x');
  });

  it('leaves a link that is a variable alone', () => {
    expect(normaliseDocLinks(doc).content?.[1].attrs?.externalLink).toBe('links.portal');
  });

  it('does not mutate its input', () => {
    normaliseDocLinks(doc);

    expect(doc.content?.[0].attrs?.externalLink).toBe('example.com');
  });

  it('drops a text link whose scheme is refused, so it never reaches the saved email', () => {
    const refused: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'hi', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }],
        },
      ],
    };

    expect(normaliseDocLinks(refused).content?.[0].content?.[0].marks).toEqual([]);
  });

  it('empties a button url or image link whose scheme is refused', () => {
    const refused: JSONContent = {
      type: 'doc',
      content: [
        { type: 'button', attrs: { text: 'Go', url: 'javascript:alert(1)', isUrlVariable: false } },
        { type: 'image', attrs: { src: 'a.png', externalLink: 'data:text/html,x', isExternalLinkVariable: false } },
      ],
    };
    const out = normaliseDocLinks(refused);

    expect(out.content?.[0].attrs?.url).toBe('');
    expect(out.content?.[1].attrs?.externalLink).toBe('');
  });

  describe('text link marks', () => {
    const linkDoc = (attrs: Record<string, unknown>): JSONContent => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'link', attrs }] }] }],
    });

    const hrefOf = (node: JSONContent) => node.content?.[0].content?.[0].marks?.[0].attrs?.href;

    it('leaves a text link that is a variable alone, like an image or button link', () => {
      expect(hrefOf(normaliseDocLinks(linkDoc({ href: 'links.portal', isUrlVariable: true })))).toBe('links.portal');
    });

    it('still prefixes a text link that is not a variable', () => {
      expect(hrefOf(normaliseDocLinks(linkDoc({ href: 'example.com/x', isUrlVariable: false })))).toBe(
        'https://example.com/x',
      );
    });

    it('turns a bare email address into a mailto link instead of an https one', () => {
      expect(hrefOf(normaliseDocLinks(linkDoc({ href: 'hello@example.com' })))).toBe('mailto:hello@example.com');
    });
  });
});

describe('normaliseHtmlLinks', () => {
  it('prefixes every anchor typed without a protocol and leaves the rest of the markup alone', () => {
    const html = '<p><a target="_blank" href="example.com/x?a=1&amp;b=2">Go</a> and <a href="https://a.com">A</a></p>';

    expect(normaliseHtmlLinks(html)).toBe(
      '<p><a target="_blank" href="https://example.com/x?a=1&amp;b=2">Go</a> and <a href="https://a.com">A</a></p>',
    );
  });

  it('keeps mailto, tel, anchors and merge tags as typed', () => {
    const html = '<a href="mailto:a@b.com">m</a><a href="#top">t</a><a href="{{links.portal}}">v</a>';

    expect(normaliseHtmlLinks(html)).toBe(html);
  });

  it('does not touch an image src', () => {
    const html = '<img src="cdn.example.com/a.png">';

    expect(normaliseHtmlLinks(html)).toBe(html);
  });

  it('turns an email address typed without a protocol into a mailto link', () => {
    expect(normaliseHtmlLinks('<a href="hello@example.com">Email us</a>')).toBe(
      '<a href="mailto:hello@example.com">Email us</a>',
    );
  });
});
