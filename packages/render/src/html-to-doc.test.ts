import { render as renderMarkup } from '@react-email/render';
import type { JSONContent } from '@tiptap/core';

import { Deleditor } from './deleditor';
import {
  DocMarkType,
  DocNodeType,
  EMPTY_DOC,
  liftConditionalMarkers,
  withConditionalSentinels,
} from './email';
import { htmlToDoc } from './html-to-doc';

const MERGE_TAG = '{{user.firstName}}';

const LAYOUT_TABLE_HTML = [
  '<table role="presentation" width="100%">',
  '<tr><td width="50%"><p>Hello {{user.firstName}}</p></td>',
  '<tr><td><table role="presentation"><tr><td>Nested cell</td></tr></table></td></tr>',
  '</table>',
].join('');

const blocks = (doc: JSONContent): JSONContent[] => doc.content ?? [];

const firstHtmlCodeBlock = (doc: JSONContent): JSONContent => {
  const node = blocks(doc).find((block) => block.type === DocNodeType.HtmlCodeBlock);

  if (!node) throw new Error('No htmlCodeBlock node was produced.');

  return node;
};

const htmlCodeBlockText = (doc: JSONContent): string => firstHtmlCodeBlock(doc).content?.[0]?.text ?? '';

describe('htmlToDoc — native mapping', () => {
  it('maps paragraphs to paragraph nodes', () => {
    const doc = htmlToDoc('<p>First</p><p>Second</p>');

    expect(doc.type).toBe(DocNodeType.Doc);
    expect(blocks(doc)).toEqual([
      { type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'First' }] },
      { type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Second' }] },
    ]);
  });

  it('maps h1/h2/h3 to headings carrying their level', () => {
    const doc = htmlToDoc('<h1>One</h1><h2>Two</h2><h3>Three</h3>');

    expect(blocks(doc).map((block) => [block.type, block.attrs?.level])).toEqual([
      [DocNodeType.Heading, 1],
      [DocNodeType.Heading, 2],
      [DocNodeType.Heading, 3],
    ]);
  });

  it('maps bulleted and numbered lists to list nodes', () => {
    const doc = htmlToDoc('<ul><li>Alpha</li><li>Beta</li></ul><ol><li>Gamma</li></ol>');

    expect(blocks(doc)[0]).toEqual({
      type: DocNodeType.BulletList,
      content: [
        {
          type: DocNodeType.ListItem,
          content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Alpha' }] }],
        },
        {
          type: DocNodeType.ListItem,
          content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Beta' }] }],
        },
      ],
    });
    expect(blocks(doc)[1].type).toBe(DocNodeType.OrderedList);
  });

  it('maps inline formatting tags to marks', () => {
    const doc = htmlToDoc('<p><strong>b</strong><em>i</em><u>u</u><s>s</s><code>c</code></p>');
    const markTypes = blocks(doc)[0].content?.map((node) => node.marks?.[0]?.type);

    expect(markTypes).toEqual([
      DocMarkType.Bold,
      DocMarkType.Italic,
      DocMarkType.Underline,
      DocMarkType.Strike,
      DocMarkType.Code,
    ]);
  });

  it('maps anchors to a link mark carrying the href', () => {
    const doc = htmlToDoc('<p>Go to <a href="https://example.com">Example</a></p>');
    const linked = blocks(doc)[0].content?.[1];

    expect(linked).toEqual({
      type: DocNodeType.Text,
      text: 'Example',
      marks: [{ type: DocMarkType.Link, attrs: { href: 'https://example.com' } }],
    });
  });

  it('maps rules, breaks and standalone images', () => {
    const doc = htmlToDoc('<hr /><p>a<br />b</p><div><img src="/logo.png" alt="Logo" width="120" height="40" /></div>');

    expect(blocks(doc)[0]).toEqual({ type: DocNodeType.HorizontalRule });
    expect(blocks(doc)[1].content?.[1]).toEqual({ type: DocNodeType.HardBreak });
    expect(blocks(doc)[2]).toEqual({
      type: DocNodeType.Image,
      attrs: {
        src: '/logo.png',
        alt: 'Logo',
        title: null,
        width: '120',
        height: '40',
        alignment: 'center',
      },
    });
  });

  it('maps blockquotes to a blockquote wrapping block content', () => {
    const doc = htmlToDoc('<blockquote>Quoted</blockquote>');

    expect(blocks(doc)[0]).toEqual({
      type: DocNodeType.Blockquote,
      content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Quoted' }] }],
    });
  });
});

describe('htmlToDoc — preserved constructs', () => {
  it('preserves a nested layout table whole in an htmlCodeBlock', () => {
    const doc = htmlToDoc(LAYOUT_TABLE_HTML);
    const preserved = htmlCodeBlockText(doc);

    expect(firstHtmlCodeBlock(doc).attrs).toEqual({ activeTab: 'code', showIfKey: '' });
    expect(preserved).toContain('<table role="presentation" width="100%">');
    expect(preserved).toContain('<td width="50%">');
    expect(preserved).toContain('Nested cell');
    expect(preserved.match(/<table/g)).toHaveLength(2);
  });

  it('preserves inline styling by keeping the whole block raw', () => {
    const doc = htmlToDoc('<p style="color:#2563EB">Styled</p>');

    expect(htmlCodeBlockText(doc)).toBe('<p style="color:#2563EB">Styled</p>');
  });

  it('preserves unknown tags verbatim', () => {
    const doc = htmlToDoc('<p>Kept</p><h4>Heading four</h4>');

    expect(blocks(doc)[0].type).toBe(DocNodeType.Paragraph);
    expect(htmlCodeBlockText(doc)).toBe('<h4>Heading four</h4>');
  });

  it('preserves an image sharing a line with text rather than splitting it', () => {
    const doc = htmlToDoc('<p>Before <img src="/icon.png" /> after</p>');

    expect(htmlCodeBlockText(doc)).toContain('<img src="/icon.png"');
    expect(htmlCodeBlockText(doc)).toContain('Before');
    expect(htmlCodeBlockText(doc)).toContain('after');
  });

  it('preserves a comment between blocks instead of dropping it', () => {
    const doc = htmlToDoc('<p>Body</p><!--[if mso]><i></i><![endif]-->');

    expect(htmlCodeBlockText(doc)).toBe('<!--[if mso]><i></i><![endif]-->');
  });

  it('keeps a document whole when a comment sits outside the body', () => {
    const html = '<!--[if mso]><i></i><![endif]--><p>Body</p>';
    const doc = htmlToDoc(html);

    expect(htmlCodeBlockText(doc)).toBe(html);
  });

  it('keeps a style block\'s CSS text when the document carries a stylesheet', () => {
    const html = '<style>.headline { color: #2563EB; font-size: 24px; }</style><p class="headline">Welcome</p>';
    const doc = htmlToDoc(html);

    expect(blocks(doc)).toHaveLength(1);
    expect(htmlCodeBlockText(doc)).toBe(html);
    expect(htmlCodeBlockText(doc)).toContain('.headline { color: #2563EB; font-size: 24px; }');
  });

  it('keeps a full document with a head section whole', () => {
    const html = '<html><head><title>Notice</title></head><body><p>Body</p></body></html>';
    const doc = htmlToDoc(html);

    expect(htmlCodeBlockText(doc)).toBe(html);
  });
});

describe('htmlToDoc — merge tags', () => {
  it('carries a merge tag through a paragraph byte-exact', () => {
    const doc = htmlToDoc(`<p>Dear ${MERGE_TAG},</p>`);

    expect(blocks(doc)[0].content?.[0].text).toBe(`Dear ${MERGE_TAG},`);
  });

  it('carries a merge tag through a preserved table byte-exact', () => {
    const doc = htmlToDoc(LAYOUT_TABLE_HTML);

    expect(htmlCodeBlockText(doc)).toContain(`Hello ${MERGE_TAG}`);
  });

  it('carries a merge tag through a preserved stylesheet document byte-exact', () => {
    const doc = htmlToDoc(`<style>p { margin: 0; }</style><p>Hi ${MERGE_TAG}</p>`);

    expect(htmlCodeBlockText(doc)).toContain(`Hi ${MERGE_TAG}`);
  });
});

describe('htmlToDoc — block-level conditionals', () => {
  const BOOKING_HTML = [
    '<p>Thank you for your booking. Your booking is confirmed as follows:</p>',
    '{{#if resume_critique}}<p>Resume Critique<br/>• <strong>Date:</strong> {{resume_critique.date}}</p>',
    '{{/if}}',
  ].join('\n');

  it('carries a marker pair sitting between blocks as a showIfKey on the block it encloses', () => {
    const doc = htmlToDoc(BOOKING_HTML);

    expect(blocks(doc)).toHaveLength(2);
    expect(blocks(doc)[0].attrs).toBeUndefined();
    expect(blocks(doc)[1].type).toBe(DocNodeType.Paragraph);
    expect(blocks(doc)[1].attrs).toEqual({ showIfKey: 'resume_critique' });
    expect(blocks(doc).some((block) => block.type === DocNodeType.HtmlCodeBlock)).toBe(false);
  });

  it('strips the marker text once it has become a rule', () => {
    const serialised = JSON.stringify(htmlToDoc(BOOKING_HTML));

    expect(serialised).not.toContain('#if');
    expect(serialised).toContain('{{resume_critique.date}}');
  });

  it('puts the rule on every block a single pair encloses', () => {
    const doc = htmlToDoc('<p>Intro</p>{{#if mock_interview}}<p>a</p><h2>b</h2>{{/if}}');

    expect(blocks(doc).map((block) => [block.type, block.attrs?.showIfKey])).toEqual([
      [DocNodeType.Paragraph, undefined],
      [DocNodeType.Paragraph, 'mock_interview'],
      [DocNodeType.Heading, 'mock_interview'],
    ]);
  });

  it('leaves a marker sitting inside a block as literal text', () => {
    const doc = htmlToDoc('<p>Venue{{#if session.venue_map_url}} map{{/if}}</p>');

    expect(blocks(doc)).toEqual([{
      type: DocNodeType.Paragraph,
      content: [{ type: DocNodeType.Text, text: 'Venue{{#if session.venue_map_url}} map{{/if}}' }],
    }]);
  });

  it('leaves a nested marker inside a converted block as literal text', () => {
    const doc = htmlToDoc('{{#if resume_critique}}<p>Venue{{#if resume_critique.url}} link{{/if}}</p>{{/if}}');

    expect(blocks(doc)).toEqual([{
      type: DocNodeType.Paragraph,
      attrs: { showIfKey: 'resume_critique' },
      content: [{ type: DocNodeType.Text, text: 'Venue{{#if resume_critique.url}} link{{/if}}' }],
    }]);
  });

  it('carries a marker pair sitting between nested siblings as a showIfKey on those siblings', () => {
    const doc = htmlToDoc('<blockquote><p>a</p>{{#if x}}<p>b</p><h2>c</h2>{{/if}}</blockquote>');

    expect(blocks(doc)).toEqual([{
      type: DocNodeType.Blockquote,
      content: [
        { type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'a' }] },
        {
          type: DocNodeType.Paragraph,
          attrs: { showIfKey: 'x' },
          content: [{ type: DocNodeType.Text, text: 'b' }],
        },
        {
          type: DocNodeType.Heading,
          attrs: { level: 2, showIfKey: 'x' },
          content: [{ type: DocNodeType.Text, text: 'c' }],
        },
      ],
    }]);
  });

  it('routes an unpairable structure to the raw document', () => {
    const unpairable = [
      '<p>a</p>{{#if x}}<p>b</p>',
      '<p>a</p><p>b{{#if x}}</p>{{/if}}',
      '<p>a</p>{{#if}}<p>b</p>{{/if}}',
    ];

    unpairable.forEach((html) => {
      expect(htmlCodeBlockText(htmlToDoc(html))).toBe(html);
    });
  });

  it('keeps a wrapper raw when the markers among its own children cannot be paired', () => {
    const html = '<blockquote><p>a</p>{{#if x}}<p>b</p></blockquote>';

    expect(htmlCodeBlockText(htmlToDoc(html))).toBe('<blockquote><p>a</p>{{#if x}}<p>b</p></blockquote>');
  });

  it('keeps a region it cannot lift raw without collapsing the rest of the document', () => {
    const unsupported = [
      ['<p>a</p>{{#if x}}<ul><li>b</li></ul>{{/if}}', '{{#if x}}<ul><li>b</li></ul>{{/if}}'],
      ['<p>a</p>{{#if x}}<p style="color:#2563EB">b</p>{{/if}}', '{{#if x}}<p style="color:#2563EB">b</p>{{/if}}'],
      ['<p>a</p>{{#if x}}<blockquote>b</blockquote>{{/if}}', '{{#if x}}<blockquote>b</blockquote>{{/if}}'],
      ['<p>a</p>{{#if x}}{{/if}}', '{{#if x}}{{/if}}'],
      ['<p>a</p>{{#if x}}<p>b</p>{{#if y}}<p>c</p>{{/if}}{{/if}}', '{{#if x}}<p>b</p>{{#if y}}<p>c</p>{{/if}}{{/if}}'],
    ];

    unsupported.forEach(([html, region]) => {
      expect(blocks(htmlToDoc(html))).toEqual([
        { type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'a' }] },
        {
          type: DocNodeType.HtmlCodeBlock,
          attrs: { activeTab: 'code', showIfKey: '' },
          content: [{ type: DocNodeType.Text, text: region }],
        },
      ]);
    });
  });

  it('routes every other block helper to the raw document', () => {
    const helpers = [
      '<p>a</p>{{#each items}}<p>b</p>{{/each}}',
      '<p>a</p>{{#if x}}<p>b</p>{{else}}<p>c</p>{{/if}}',
    ];

    helpers.forEach((html) => {
      expect(blocks(htmlToDoc(html))).toEqual([
        {
          type: DocNodeType.HtmlCodeBlock,
          attrs: { activeTab: 'code', showIfKey: '' },
          content: [{ type: DocNodeType.Text, text: html }],
        },
      ]);
    });
  });

  it('still maps a body carrying only plain substitutions natively', () => {
    const doc = htmlToDoc(`<p>Dear ${MERGE_TAG}, see you at {{session.venue}}.</p>`);

    expect(blocks(doc)).toEqual([
      {
        type: DocNodeType.Paragraph,
        content: [{ type: DocNodeType.Text, text: `Dear ${MERGE_TAG}, see you at {{session.venue}}.` }],
      },
    ]);
    expect(blocks(doc).some((block) => block.type === DocNodeType.HtmlCodeBlock)).toBe(false);
  });

  it('never drops a bare text node between block elements', () => {
    const doc = htmlToDoc('<p>Before</p>\n  Loose copy between blocks.  \n<p>After</p>');

    expect(blocks(doc).map((block) => block.content?.[0]?.text)).toEqual([
      'Before',
      'Loose copy between blocks.',
      'After',
    ]);
  });
});

describe('htmlToDoc — empty input', () => {
  it('returns a single empty paragraph for an empty string', () => {
    expect(htmlToDoc('')).toEqual(EMPTY_DOC);
  });

  it('returns a single empty paragraph for whitespace-only input', () => {
    expect(htmlToDoc('   \n  ')).toEqual(EMPTY_DOC);
  });
});

describe('htmlToDoc — round trip through the renderer', () => {
  it('renders every produced node and keeps the original visible text', async () => {
    const html = [
      '<h1>Session confirmed</h1>',
      `<p>Dear ${MERGE_TAG}, your <strong>coaching session</strong> is booked.</p>`,
      '<ul><li>Bring your resume</li><li>Arrive 10 minutes early</li></ul>',
      '<blockquote>Reply to reschedule.</blockquote>',
      '<hr />',
      '<p>Visit <a href="https://example.com">Example</a>.</p>',
      LAYOUT_TABLE_HTML,
    ].join('');

    const deleditor = new Deleditor(htmlToDoc(html));

    deleditor.setVariableFormatter(({ variable }) => `{{${variable}}}`);
    deleditor.setShouldReplaceVariableValues(false);

    const rendered = await renderMarkup(deleditor.markup());

    expect(rendered).toContain('Session confirmed');
    expect(rendered).toContain('coaching session');
    expect(rendered).toContain('Bring your resume');
    expect(rendered).toContain('Arrive 10 minutes early');
    expect(rendered).toContain('Reply to reschedule.');
    expect(rendered).toContain('https://example.com');
    expect(rendered).toContain('Nested cell');
    expect(rendered).toContain(MERGE_TAG);
  });
});

describe('htmlToDoc — conditional round trip through the renderer', () => {
  const renderBody = async (doc: JSONContent): Promise<string> => {
    const deleditor = new Deleditor(withConditionalSentinels(doc));

    deleditor.setVariableFormatter(({ variable }) => `{{${variable}}}`);
    deleditor.setShouldReplaceVariableValues(false);

    return liftConditionalMarkers(await renderMarkup(deleditor.markup()));
  };

  it('writes the marker pair back outside the block it enclosed', async () => {
    const html = '<p>Intro</p>{{#if resume_critique}}<p>Resume Critique on {{resume_critique.date}}</p>{{/if}}';
    const rendered = await renderBody(htmlToDoc(html));

    expect(rendered).toContain('{{#if resume_critique}}<p ');
    expect(rendered).toContain('</p>{{/if}}');
    expect(rendered).toContain('{{resume_critique.date}}');
    expect(rendered).not.toContain('<p style="font-size:15px;line-height:26.25px;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;color:#374151;margin:0 0 20px 0;margin-top:0;margin-right:0;margin-bottom:20px;margin-left:0">{{#if');
  });

  it('brackets a multi-block region once rather than per block', async () => {
    const html = '{{#if mock_interview}}<p>a</p><p>b</p>{{/if}}';
    const rendered = await renderBody(htmlToDoc(html));

    expect(rendered.match(/\{\{#if mock_interview\}\}/g)).toHaveLength(1);
    expect(rendered.match(/\{\{\/if\}\}/g)).toHaveLength(1);
  });

  it('writes a nested pair back among the same siblings it was read from', async () => {
    const html = '<blockquote><p>Intro</p>{{#if resume_critique}}<p>Details</p>{{/if}}</blockquote>';
    const rendered = await renderBody(htmlToDoc(html));

    expect(rendered).toContain('{{#if resume_critique}}<p ');
    expect(rendered).toContain('Details');
    expect(rendered).toContain('</p>{{/if}}');
    expect(rendered.match(/\{\{#if resume_critique\}\}/g)).toHaveLength(1);
  });

  it('keeps an inline marker where it sat inside the block', async () => {
    const html = '<p>Venue{{#if session.venue_map_url}} <a href="https://example.com">Example Maps</a>{{/if}}</p>';
    const rendered = await renderBody(htmlToDoc(html));

    expect(rendered).toContain('Venue{{#if session.venue_map_url}} <a href="https://example.com"');
    expect(rendered).toContain('Example Maps</a>{{/if}}</p>');
  });
});

/**
 * Table cell content: unconvertible versus empty.
 */
describe('htmlToDoc — table cell content (unconvertible vs empty)', () => {
  it('falls back to a raw block for a cell whose content cannot be mapped, rather than emptying it', () => {
    // An unclosed `{{#if}}` between two block siblings inside the cell leaves `levelBlocks` unable
    // to pair the marker, so `childBlocks(td)` returns `null` (unconvertible) rather than `[]` (empty).
    const html = '<table><tr><td><p>a</p>{{#if x}}<p>b</p></td></tr></table>';
    const cell = blocks(htmlToDoc(html))[0].content?.[0]?.content?.[0];

    expect(cell?.content?.[0]?.type).toBe(DocNodeType.HtmlCodeBlock);
    expect(JSON.stringify(cell)).toContain('{{#if x}}');
    expect(JSON.stringify(cell)).toContain('<p>a</p>');
    expect(JSON.stringify(cell)).toContain('<p>b</p>');
  });

  it('still renders a genuinely empty cell as an empty paragraph', () => {
    const html = '<table><tr><td></td></tr></table>';
    const cell = blocks(htmlToDoc(html))[0].content?.[0]?.content?.[0];

    expect(cell?.content).toEqual([{ type: DocNodeType.Paragraph }]);
  });
});

describe('htmlToDoc — bare <mark>', () => {
  it('carries a Highlight mark for a <mark> with no background-color style', () => {
    const doc = htmlToDoc('<p><mark>Important</mark></p>');
    const marks = blocks(doc)[0].content?.[0]?.marks;

    expect(marks).toEqual([{ type: DocMarkType.Highlight }]);
  });

  it('still carries the colour when a <mark> does set background-color', () => {
    const doc = htmlToDoc('<p><mark style="background-color:#FFF3CD">Important</mark></p>');
    const marks = blocks(doc)[0].content?.[0]?.marks;

    expect(marks).toEqual([{ type: DocMarkType.Highlight, attrs: { color: '#FFF3CD' } }]);
  });
});

describe('htmlToDoc — nested same-property spans', () => {
  it('lets the inner font-size win over the outer one', () => {
    const html = '<p><span style="font-size:12px">outer <span style="font-size:18px">inner</span></span></p>';
    const [outerText, innerText] = blocks(htmlToDoc(html))[0].content ?? [];

    expect(outerText?.marks).toEqual([{ type: DocMarkType.TextStyle, attrs: { fontSize: '12px' } }]);
    expect(innerText?.marks).toEqual([{ type: DocMarkType.TextStyle, attrs: { fontSize: '18px' } }]);
  });

  it('still only applies a valueless mark once when it repeats on a nested tag', () => {
    const doc = htmlToDoc('<p><strong>outer <strong>inner</strong></strong></p>');
    const text = blocks(doc)[0].content?.[0];

    expect(text?.marks).toEqual([{ type: DocMarkType.Bold }]);
  });
});

describe('htmlToDoc — uppercase align/style values', () => {
  it('recognises an uppercase align attribute the same as its lowercase form', () => {
    const doc = htmlToDoc('<p align="CENTER">Centred</p>');

    expect(blocks(doc)[0].attrs?.textAlign).toBe('center');
    expect(blocks(doc)[0].type).not.toBe(DocNodeType.HtmlCodeBlock);
  });

  it('recognises an uppercase text-align style value', () => {
    const doc = htmlToDoc('<p style="text-align:RIGHT">Right</p>');

    expect(blocks(doc)[0].attrs?.textAlign).toBe('right');
  });
});

const firstBlock = (parsed: JSONContent): JSONContent => (parsed.content ?? [])[0];

describe('htmlToDoc — formatting maps onto the node and mark shapes the extensions read', () => {
  it('maps an inline font-size style onto the textStyle mark the font-size extension reads', () => {
    const block = firstBlock(htmlToDoc('<p><span style="font-size: 18px">Big</span></p>'));

    expect(block.content?.[0]).toEqual({
      type: DocNodeType.Text,
      text: 'Big',
      marks: [{ type: DocMarkType.TextStyle, attrs: { fontSize: '18px' } }],
    });
  });

  it('maps a highlight <mark> onto the highlight mark the highlight extension reads', () => {
    const block = firstBlock(htmlToDoc('<p><mark style="background-color: #FFF3B0">Flagged</mark></p>'));

    expect(block.content?.[0]).toEqual({
      type: DocNodeType.Text,
      text: 'Flagged',
      marks: [{ type: DocMarkType.Highlight, attrs: { color: '#FFF3B0' } }],
    });
  });

  it('maps a paragraph line-height style onto the attr the line-height extension reads', () => {
    const block = firstBlock(htmlToDoc('<p style="line-height: 1.8">Spaced</p>'));

    expect(block.attrs?.lineHeight).toBe('1.8');
  });

  it('maps a heading text-align style onto the attr `TextAlign` reads', () => {
    const block = firstBlock(htmlToDoc('<h2 style="text-align: center">Centred</h2>'));

    expect(block.attrs).toMatchObject({ level: 2, textAlign: 'center' });
  });

  it('maps the legacy align attribute the same way as the text-align style', () => {
    const block = firstBlock(htmlToDoc('<p align="right">Aligned</p>'));

    expect(block.attrs?.textAlign).toBe('right');
  });

  it('recognises text-transform without forcing the raw fallback, even though the capitalise extension stores no attribute to carry it onto', () => {
    const parsed = htmlToDoc('<p><span style="text-transform: uppercase">Shout</span></p>');

    expect((parsed.content ?? []).map((block) => block.type)).not.toContain(DocNodeType.HtmlCodeBlock);
  });

  it('maps a plain table onto the table/tableRow/tableHeader/tableCell nodes the table extensions registers', () => {
    const html = '<table><tbody><tr><th>Time</th></tr><tr><td>9am</td></tr></tbody></table>';
    const block = firstBlock(htmlToDoc(html));

    expect(block).toEqual({
      type: DocNodeType.Table,
      content: [
        {
          type: DocNodeType.TableRow,
          content: [{
            type: DocNodeType.TableHeader,
            attrs: { colspan: 1, rowspan: 1 },
            content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: 'Time' }] }],
          }],
        },
        {
          type: DocNodeType.TableRow,
          content: [{
            type: DocNodeType.TableCell,
            attrs: { colspan: 1, rowspan: 1 },
            content: [{ type: DocNodeType.Paragraph, content: [{ type: DocNodeType.Text, text: '9am' }] }],
          }],
        },
      ],
    });
  });

  it('carries a cell colspan/rowspan through onto the cell node attrs', () => {
    const html = '<table><tr><td colspan="2" rowspan="3">Merged</td></tr></table>';
    const cell = firstBlock(htmlToDoc(html)).content?.[0].content?.[0];

    expect(cell?.attrs).toEqual({ colspan: 2, rowspan: 3 });
  });

  it('still falls back to a raw htmlCodeBlock for a style declaration it does not recognise', () => {
    const parsed = htmlToDoc('<p style="color:#2563EB">Styled</p>');

    expect(firstBlock(parsed).type).toBe(DocNodeType.HtmlCodeBlock);
  });

  it('still falls back to a raw htmlCodeBlock for a table carrying an attribute no table node has', () => {
    const parsed = htmlToDoc('<table role="presentation"><tr><td>Layout</td></tr></table>');

    expect(firstBlock(parsed).type).toBe(DocNodeType.HtmlCodeBlock);
  });
});

