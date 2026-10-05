import type { JSONContent } from '@tiptap/core';

import {
  collectConditionalKeys,
  DocNodeType,
  EMPTY_DOC,
  hasUnsupportedConditionalNode,
  isDoc,
  liftConditionalMarkers,
  docHasEditorContent,
  stripRemoteWebFont,
  withConditionalSentinels,
  withResponsiveImages,
} from './email';

describe('isDoc', () => {
  it('accepts a TipTap document root', () => {
    expect(isDoc({ type: 'doc', content: [] })).toBe(true);
  });

  it('rejects non-documents', () => {
    expect(isDoc({ counters: {} })).toBe(false);
    expect(isDoc(null)).toBe(false);
  });
});

describe('docHasEditorContent', () => {
  it('treats the blank design as empty', () => {
    expect(docHasEditorContent(EMPTY_DOC)).toBe(false);
    expect(
      docHasEditorContent({
        type: DocNodeType.Doc,
        content: [{ type: DocNodeType.Paragraph, attrs: { textAlign: 'left' } }],
      }),
    ).toBe(false);
  });

  it('treats author text, images and merge tags as content', () => {
    expect(
      docHasEditorContent({
        type: DocNodeType.Doc,
        content: [
          {
            type: DocNodeType.Paragraph,
            content: [{ type: DocNodeType.Text, text: 'Hello' }],
          },
        ],
      }),
    ).toBe(true);
    expect(
      docHasEditorContent({
        type: DocNodeType.Doc,
        content: [{ type: DocNodeType.Image, attrs: { src: 'https://cdn.example/hero.png' } }],
      }),
    ).toBe(true);
    expect(
      docHasEditorContent({
        type: DocNodeType.Doc,
        content: [
          {
            type: DocNodeType.Paragraph,
            content: [{ type: DocNodeType.Variable, attrs: { id: 'participant.full_name' } }],
          },
        ],
      }),
    ).toBe(true);
  });
});

describe('hasUnsupportedConditionalNode', () => {
  it('allows a showIfKey on a nested text block', () => {
    const doc = {
      type: DocNodeType.Doc,
      content: [
        { type: DocNodeType.Paragraph },
        {
          type: 'section',
          content: [{ type: DocNodeType.Paragraph, attrs: { showIfKey: 'is_final_year' } }],
        },
      ],
    };

    expect(hasUnsupportedConditionalNode(doc)).toBe(false);
  });

  it('allows a showIfKey on a heading', () => {
    const doc = {
      type: DocNodeType.Doc,
      content: [{ type: DocNodeType.Heading, attrs: { level: 2, showIfKey: 'is_bundled' } }],
    };

    expect(hasUnsupportedConditionalNode(doc)).toBe(false);
  });

  it('finds a showIfKey on a block that cannot carry the marker back out', () => {
    const doc = {
      type: DocNodeType.Doc,
      content: [
        { type: DocNodeType.Paragraph },
        { type: DocNodeType.Image, attrs: { src: '/logo.png', showIfKey: 'is_final_year' } },
      ],
    };

    expect(hasUnsupportedConditionalNode(doc)).toBe(true);
  });

  it('ignores the null and empty showIfKey every block carries by default', () => {
    const doc = {
      type: DocNodeType.Doc,
      content: [
        { type: DocNodeType.Paragraph, attrs: { showIfKey: null } },
        { type: 'spacer', attrs: { height: 8, showIfKey: null } },
        { type: DocNodeType.HtmlCodeBlock, attrs: { activeTab: 'code', showIfKey: '' } },
      ],
    };

    expect(hasUnsupportedConditionalNode(doc)).toBe(false);
  });

  it('ignores a document without attributes', () => {
    expect(
      hasUnsupportedConditionalNode({
        type: DocNodeType.Doc,
        content: [{ type: DocNodeType.Paragraph }],
      }),
    ).toBe(false);
  });
});

describe('withConditionalSentinels', () => {
  const conditionalDoc: JSONContent = {
    type: DocNodeType.Doc,
    content: [
      {
        type: DocNodeType.Paragraph,
        attrs: { showIfKey: 'resume_critique' },
        content: [{ type: DocNodeType.Text, text: 'Resume Critique' }],
      },
    ],
  };

  it('brackets the block content and clears the rule so the renderer keeps the node', () => {
    expect(withConditionalSentinels(conditionalDoc).content?.[0]).toEqual({
      type: DocNodeType.Paragraph,
      attrs: { showIfKey: null },
      content: [
        { type: DocNodeType.Text, text: '⟦IF:resume_critique⟧' },
        { type: DocNodeType.Text, text: 'Resume Critique' },
        { type: DocNodeType.Text, text: '⟦ENDIF⟧' },
      ],
    });
  });

  it('leaves the source document untouched', () => {
    withConditionalSentinels(conditionalDoc);

    expect(conditionalDoc.content?.[0].content).toHaveLength(1);
    expect(conditionalDoc.content?.[0].attrs?.showIfKey).toBe('resume_critique');
  });

  it('leaves a block without a rule alone', () => {
    const doc: JSONContent = {
      type: DocNodeType.Doc,
      content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Plain' }] }],
    };

    expect(withConditionalSentinels(doc)).toEqual(doc);
  });
});

describe('liftConditionalMarkers', () => {
  it('moves the markers outside the rendered element', () => {
    const rendered = '<p style="color:#374151">⟦IF:resume_critique⟧Resume Critique⟦ENDIF⟧</p>';

    expect(liftConditionalMarkers(rendered)).toBe(
      '{{#if resume_critique}}<p style="color:#374151">Resume Critique</p>{{/if}}',
    );
  });

  it('keeps an inline marker and a merge tag byte-exact', () => {
    const rendered = '<p>⟦IF:a⟧Dear {{participant.full_name}}{{#if b}} and guest{{/if}}⟦ENDIF⟧</p>';

    expect(liftConditionalMarkers(rendered)).toBe(
      '{{#if a}}<p>Dear {{participant.full_name}}{{#if b}} and guest{{/if}}</p>{{/if}}',
    );
  });

  it('throws rather than emit a body still carrying a sentinel', () => {
    expect(() => liftConditionalMarkers('<p>Dear ⟦IF:a⟧guest⟦ENDIF⟧</p>')).toThrow();
  });
});

describe('collectConditionalKeys', () => {
  it('collects every distinct rule already in the document, first use first', () => {
    const doc: JSONContent = {
      type: DocNodeType.Doc,
      content: [
        { type: DocNodeType.Heading, attrs: { level: 2, showIfKey: 'resume_critique' } },
        { type: DocNodeType.Paragraph, attrs: { showIfKey: 'mock_interview' } },
        { type: DocNodeType.Paragraph, attrs: { showIfKey: 'resume_critique' } },
      ],
    };

    expect(collectConditionalKeys(doc)).toEqual(['resume_critique', 'mock_interview']);
  });

  it('finds a rule nested inside a container block', () => {
    const doc: JSONContent = {
      type: DocNodeType.Doc,
      content: [
        {
          type: 'section',
          content: [{ type: DocNodeType.Paragraph, attrs: { showIfKey: 'has_venue' } }],
        },
      ],
    };

    expect(collectConditionalKeys(doc)).toEqual(['has_venue']);
  });

  it('ignores the null, empty and whitespace-only keys blocks carry by default', () => {
    const doc: JSONContent = {
      type: DocNodeType.Doc,
      content: [
        { type: DocNodeType.Paragraph, attrs: { showIfKey: null } },
        { type: DocNodeType.Paragraph, attrs: { showIfKey: '' } },
        { type: DocNodeType.Paragraph, attrs: { showIfKey: '   ' } },
        { type: DocNodeType.Paragraph },
      ],
    };

    expect(collectConditionalKeys(doc)).toEqual([]);
  });

  it('trims a stored key so it matches the one the picker offers', () => {
    const doc: JSONContent = {
      type: DocNodeType.Doc,
      content: [{ type: DocNodeType.Paragraph, attrs: { showIfKey: ' resume_critique ' } }],
    };

    expect(collectConditionalKeys(doc)).toEqual(['resume_critique']);
  });
});

describe('stripRemoteWebFont', () => {
  const fontFace = [
    '@font-face {',
    "  font-family: 'Inter';",
    '  font-style: normal;',
    '  font-weight: 400;',
    "  mso-font-alt: 'sans-serif';",
    "  src: url(https://rsms.me/inter/font-files/Inter-Regular.woff2?v=3.19) format('woff2');",
    '}',
  ].join('\n');

  it('drops the rsms.me Inter src and keeps the family name', () => {
    const out = stripRemoteWebFont(fontFace);

    expect(out).not.toContain('rsms.me');
    expect(out).toContain("font-family: 'Inter'");
    expect(out).toContain("mso-font-alt: 'sans-serif'");
  });

  it('leaves HTML without that origin unchanged', () => {
    expect(stripRemoteWebFont('<p>Hello</p>')).toBe('<p>Hello</p>');
  });
});

describe('withResponsiveImages', () => {
  const blockImage = '<img alt="Image" src="https://cdn/i.png" style="display:block;outline:none;'
    + 'border:none;text-decoration:none;width:600px;height:400px;max-width:100%;border-radius:0"/>';
  const inlineImage = '<img src="https://cdn/s.png" alt="" width="20" height="20" '
    + 'style="display:inline;vertical-align:middle;width:20px;height:20px"/>';

  it('lets a clamped block image scale its height with its width', () => {
    const out = withResponsiveImages(blockImage);

    expect(out).toContain('height:auto');
    expect(out).not.toContain('height:400px');
    expect(out).toContain('width:600px');
  });

  it('keeps an inline image in proportion and inside a narrow screen', () => {
    const out = withResponsiveImages(inlineImage);

    expect(out).toContain('height:auto');
    expect(out).not.toContain('height:20px');
    expect(out).toContain('width:20px');
    expect(out).toContain('max-width:100%');
  });

  it('drops the stale height attribute that Outlook would size the image from', () => {
    const out = withResponsiveImages(inlineImage);

    expect(out).not.toContain('height="20"');
    expect(out).toContain('width="20"');
  });

  it('adds no second max-width to an image that already clamps its width', () => {
    const out = withResponsiveImages(blockImage);

    expect((out.match(/max-width:100%/g) ?? []).length).toBe(1);
  });

  it('leaves min-height and line-height alone', () => {
    const out = withResponsiveImages('<img style="min-height:80px;line-height:20px;height:400px"/>');

    expect(out).toContain('min-height:80px');
    expect(out).toContain('line-height:20px');
    expect(out).toContain('height:auto');
  });

  it('does not mistake max-width in alt text for a clamp already on the style', () => {
    const out = withResponsiveImages('<img alt="max-width:100% on mobile" style="width:600px;height:400px"/>');

    expect(out).toContain('style="width:600px;height:auto;max-width:100%"');
  });

  it('clamps a single-quoted style attribute too', () => {
    const out = withResponsiveImages("<img src='b.png' style='width:600px;height:400px'/>");

    expect(out).toContain("style='width:600px;height:auto;max-width:100%'");
  });

  it('reads past a closing bracket inside an attribute value', () => {
    const out = withResponsiveImages('<img alt="a > b" style="height:400px"/>');

    expect(out).toContain('height:auto');
  });

  it('transforms every image in the body, not only the first', () => {
    const out = withResponsiveImages(`<p>${blockImage} and ${inlineImage}</p>`);

    expect(out.match(/height:auto/g)).toHaveLength(2);
  });

  it('is unchanged by a second pass', () => {
    const once = withResponsiveImages(inlineImage);

    expect(withResponsiveImages(once)).toBe(once);
  });

  it('clamps a bare image that carries its size as attributes only', () => {
    const out = withResponsiveImages('<img src="https://cdn/b.png" width="600" height="400">');

    expect(out).toContain('style="max-width:100%;height:auto"');
    expect(out).toContain('width="600"');
    expect(out).not.toContain('height="400"');
  });

  it('keeps a square image square rather than carving out an exception for it', () => {
    const out = withResponsiveImages('<img alt="Logo" src="https://cdn/l.png" style="width:48px;height:48px"/>');

    expect(out).toContain('style="width:48px;height:auto;max-width:100%"');
  });

  it('reads a style attribute that spans a line break instead of adding a second one', () => {
    const out = withResponsiveImages('<img src="a.png" style="width:40px;\nheight:40px;">');

    expect(out.match(/style=/g)).toHaveLength(1);
    expect(out).toContain('height:auto');
  });

  it('adds no stray separator to an empty style attribute', () => {
    const out = withResponsiveImages('<img src="a.png" style="">');

    expect(out).toContain('style="max-width:100%"');
  });

  it('leaves HTML without an image unchanged', () => {
    expect(withResponsiveImages('<p>Hello</p>')).toBe('<p>Hello</p>');
  });
});
