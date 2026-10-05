import type { JSONContent } from '@tiptap/core';

import {
  IMAGE_GAP_DEFAULT_PX,
  IMAGE_GAP_MAX_PX,
  resolveImageGap,
  rewriteDocImageSrcs,
  rewriteHtmlImageSrcs,
} from './images';

const toAbsolute = (src: string): string => (src.startsWith('/') ? `https://cdn.example.com${src}` : src);

describe('resolveImageGap', () => {
  it('accepts any whole pixel value within range', () => {
    expect(resolveImageGap(0)).toBe(0);
    expect(resolveImageGap(IMAGE_GAP_DEFAULT_PX)).toBe(IMAGE_GAP_DEFAULT_PX);
    expect(resolveImageGap(IMAGE_GAP_MAX_PX)).toBe(IMAGE_GAP_MAX_PX);
  });

  /**
   * Which gaps a toolbar offers is a UI choice. Checking a stored gap against a
   * second hardcoded list meant a host that offered its own values had every
   * one of them silently dropped at render.
   */
  it('honours a gap no default toolbar offers', () => {
    expect(resolveImageGap(12)).toBe(12);
    expect(resolveImageGap(24)).toBe(24);
  });

  it('refuses anything that is not a whole pixel count in range', () => {
    expect(resolveImageGap(7.5)).toBeUndefined();
    expect(resolveImageGap('8')).toBeUndefined();
    expect(resolveImageGap(undefined)).toBeUndefined();
    expect(resolveImageGap(-1)).toBeUndefined();
    expect(resolveImageGap(IMAGE_GAP_MAX_PX + 1)).toBeUndefined();
    expect(resolveImageGap(Number.NaN)).toBeUndefined();
    expect(resolveImageGap(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});

describe('rewriteDocImageSrcs', () => {
  const doc: JSONContent = {
    type: 'doc',
    content: [
      { type: 'image', attrs: { src: '/assets/a.png', width: 100, alt: '/not-an-image-but-a-string' } },
      { type: 'section', content: [{ type: 'image', attrs: { src: 'https://other.example.com/b.png' } }] },
    ],
  };

  it('rewrites every string attribute on every node, nested ones included', () => {
    const out = rewriteDocImageSrcs(doc, toAbsolute);

    expect(out.content?.[0].attrs).toEqual({
      src: 'https://cdn.example.com/assets/a.png',
      width: 100,
      alt: 'https://cdn.example.com/not-an-image-but-a-string',
    });
    expect(out.content?.[1].content?.[0].attrs?.src).toBe('https://other.example.com/b.png');
  });

  it('only touches the values the predicate accepts', () => {
    const out = rewriteDocImageSrcs(doc, toAbsolute, (value) => value.startsWith('/assets/'));

    expect(out.content?.[0].attrs?.src).toBe('https://cdn.example.com/assets/a.png');
    expect(out.content?.[0].attrs?.alt).toBe('/not-an-image-but-a-string');
  });

  it('does not mutate its input', () => {
    rewriteDocImageSrcs(doc, toAbsolute);

    expect(doc.content?.[0].attrs?.src).toBe('/assets/a.png');
  });
});

describe('rewriteHtmlImageSrcs', () => {
  it('rewrites the src of every image and leaves the rest of the markup byte-exact', () => {
    const html = '<p>Hello</p><img src="/a.png" alt="A" width="600" /><img alt=\'B\' src=\'/b.png\'>';

    expect(rewriteHtmlImageSrcs(html, toAbsolute)).toBe(
      '<p>Hello</p><img src="https://cdn.example.com/a.png" alt="A" width="600" />'
      + '<img alt=\'B\' src=\'https://cdn.example.com/b.png\'>',
    );
  });

  it('does not touch the src of a non-image element', () => {
    const html = '<script src="/x.js"></script>';

    expect(rewriteHtmlImageSrcs(html, toAbsolute)).toBe(html);
  });
});
