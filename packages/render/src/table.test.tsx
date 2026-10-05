import type { JSONContent } from '@tiptap/core';

import { Deleditor } from './deleditor';
import { DEFAULT_LINK_TEXT_COLOR } from './theme';

/**
 * `Deleditor.renderNode` throws `Node type "table" is not supported` on any node whose type has no matching
 * method - the four table methods are what stop a saved table from crashing the preview on every keystroke.
 */
const buildDoc = (tableContent: JSONContent[]): JSONContent => ({
  type: 'doc',
  content: [
    {
      type: 'table',
      content: tableContent,
    },
  ],
});

const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  content: text ? [{ type: 'text', text }] : undefined,
});

const headerRow = (cells: { text: string; colwidth?: (number | null)[] | null; colspan?: number }[]): JSONContent => ({
  type: 'tableRow',
  content: cells.map(({ text, colwidth = null, colspan = 1 }) => ({
    type: 'tableHeader',
    attrs: { colspan, rowspan: 1, colwidth },
    content: [paragraph(text)],
  })),
});

const bodyRow = (cells: { text: string; colwidth?: (number | null)[] | null; colspan?: number }[]): JSONContent => ({
  type: 'tableRow',
  content: cells.map(({ text, colwidth = null, colspan = 1 }) => ({
    type: 'tableCell',
    attrs: { colspan, rowspan: 1, colwidth },
    content: [paragraph(text)],
  })),
});

describe('Deleditor table rendering', () => {
  it('renders a header row as <th> with the frozen header style - shaded, semibold, left-aligned', async () => {
    const doc = buildDoc([headerRow([{ text: 'Name' }])]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toContain('<th');
    expect(html).toMatch(/background-color:#F6F6F6/);
    expect(html).toMatch(/font-weight:600/);
    expect(html).toMatch(/text-align:left/);
    expect(html).toContain('Name');
  });

  it('cell style carries all three word-break aliases together, and word-break is normal not break-word', async () => {
    const doc = buildDoc([bodyRow([{ text: 'Amount' }])]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/word-break:normal/);
    expect(html).toMatch(/overflow-wrap:break-word/);
    expect(html).toMatch(/word-wrap:break-word/);
    expect(html).not.toMatch(/word-break:break-word/);
  });

  it('table style is fixed-layout with max-width, and cell/header styles carry mso-line-height-rule', async () => {
    const doc = buildDoc([headerRow([{ text: 'Name' }]), bodyRow([{ text: 'Alice' }])]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/table-layout:fixed/);
    expect(html).toMatch(/max-width:100%/);
    expect(html).toMatch(/mso-line-height-rule:exactly/);
  });

  it('renders a merged cell with its colspan/rowspan carried onto the <td>', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        content: [
          {
            type: 'tableCell',
            attrs: { colspan: 2, rowspan: 2, colwidth: null },
            content: [paragraph('Merged')],
          },
        ],
      },
    ]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    // React's server renderer emits the DOM property name (`colSpan`/`rowSpan`), not the lowercase
    // HTML attribute spelling - this is what a real browser also normalises the attribute to on parse.
    expect(html).toContain('<td');
    expect(html).toMatch(/colSpan="2"/);
    expect(html).toMatch(/rowSpan="2"/);
  });

  it('emits a row height as BOTH the <tr height> attribute and min-height CSS on every cell in that row', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        attrs: { height: 120 },
        content: [
          { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Cell A')] },
          { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Cell B')] },
        ],
      },
    ]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    // React server-renders the DOM property name (`height`, no unit) for the deprecated <tr>
    // attribute - see the colSpan/rowSpan precedent above for the same casing behaviour.
    expect(html).toMatch(/<tr height="120"/);
    const cellStyleMatches = html.match(/min-height:120px/g) ?? [];

    expect(cellStyleMatches).toHaveLength(2);
  });

  it('clamps a row height stored below the 36px floor up to 36px in the rendered HTML', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        attrs: { height: 10 },
        content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Cell')] }],
      },
    ]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/<tr height="36"/);
    expect(html).toMatch(/min-height:36px/);
  });

  it('clamps a row height stored above the 600px ceiling down to 600px in the rendered HTML', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        attrs: { height: 5000 },
        content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Cell')] }],
      },
    ]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/<tr height="600"/);
    expect(html).toMatch(/min-height:600px/);
  });

  it('omits the height attribute and min-height CSS entirely when the row never carried a height', async () => {
    const doc = buildDoc([bodyRow([{ text: 'Cell' }])]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).not.toContain('height=');
    expect(html).not.toMatch(/min-height/);
  });

  it('wraps the table in role="presentation" with no colgroup', async () => {
    const doc = buildDoc([bodyRow([{ text: 'Cell' }])]);

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toContain('role="presentation"');
    expect(html).not.toContain('<colgroup');
    expect(html).not.toContain('<col ');
  });

  describe('showIfKey gating', () => {
    it('renders nothing for a table whose showIfKey points at a falsy payload value', async () => {
      const doc: JSONContent = {
        type: 'doc',
        content: [
          {
            type: 'table',
            attrs: { showIfKey: 'isEligible' },
            content: [bodyRow([{ text: 'Cell' }])],
          },
        ],
      };

      const deleditor = new Deleditor(doc);
      deleditor.setPayloadValues({ isEligible: false });
      const html = await deleditor.render();

      // `render()` always wraps the document in the renderer's own boilerplate `<table>`s
      // (email-safe layout), so a gated table is verified by the absence of ITS marker
      // (`table-layout:fixed`, set only by `Deleditor.table()`), not of every `<table` in the document.
      expect(html).not.toContain('table-layout:fixed');
      expect(html).not.toContain('Cell');
    });

    it('renders normally when the table carries no showIfKey - regression guard for the no-op case', async () => {
      const doc = buildDoc([bodyRow([{ text: 'Cell' }])]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();

      expect(html).toContain('<table');
      expect(html).toContain('Cell');
    });
  });

  describe('column width emission', () => {
    it('emits no width attribute or style when no column was resized', async () => {
      const doc = buildDoc([headerRow([{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }])]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();

      expect(html).not.toMatch(/width="\d+"/);
      expect(html).not.toMatch(/(?<!-)width:\d+px/);
    });

    it('one of four columns resized - the other three split the remainder evenly and the row sums to 584', async () => {
      const doc = buildDoc([
        headerRow([{ text: 'A', colwidth: [260] }, { text: 'B' }, { text: 'C' }, { text: 'D' }]),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      // 584 - 260 = 324 remaining / 3 unresized columns = 108 each
      expect(widths).toEqual([260, 108, 108, 108]);
      expect(widths.reduce((sum, w) => sum + w, 0)).toBe(584);
    });

    it('width only appears on row 0 - table-layout:fixed makes the first row govern the rest', async () => {
      const doc = buildDoc([
        headerRow([{ text: 'Name', colwidth: [300] }, { text: 'Status' }]),
        bodyRow([{ text: 'Alice', colwidth: [300] }, { text: 'Active' }]),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widthAttrCount = html.match(/width="\d+"/g)?.length ?? 0;

      expect(widthAttrCount).toBe(2);
    });

    it('clamps a resized column below 64px up to the 64px minimum', async () => {
      const doc = buildDoc([headerRow([{ text: 'A', colwidth: [10] }, { text: 'B' }])]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();

      expect(html).toMatch(/width="64"/);
    });

    it('widths survive Unset Header Row - row 0 is a tableCell, not a tableHeader', async () => {
      const doc = buildDoc([bodyRow([{ text: 'Name', colwidth: [300] }, { text: 'Status' }])]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      expect(widths).toEqual([300, 284]);
    });

    it('widths survive a plain row inserted above the header - the new row 0 carries them, not row 1', async () => {
      const doc = buildDoc([
        bodyRow([{ text: '' }, { text: '' }]),
        headerRow([{ text: 'Name', colwidth: [300] }, { text: 'Status' }]),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      // the resize on the (now) row-1 header still feeds computeColumnWidths, but emission happens
      // on row 0 - table-layout:fixed reads row 0 regardless of which row stored the colwidth.
      expect(widths).toEqual([300, 284]);
    });

    it('two over-wide resized columns scale down together - no negative width, row still sums to 584', async () => {
      const doc = buildDoc([
        headerRow([{ text: 'A', colwidth: [450] }, { text: 'B', colwidth: [450] }, { text: 'C' }]),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      expect(widths.every((w) => w >= 64)).toBe(true);
      expect(html).not.toMatch(/width="-/);
      expect(widths.reduce((sum, w) => sum + w, 0)).toBe(584);
    });

    it('all three columns resized (no unresized pool) - scaling never drops the last column below 64px', async () => {
      const doc = buildDoc([
        headerRow([{ text: 'A', colwidth: [450] }, { text: 'B', colwidth: [450] }, { text: 'C', colwidth: [70] }]),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      expect(widths.every((w) => w >= 64)).toBe(true);
      expect(widths.reduce((sum, w) => sum + w, 0)).toBe(584);
    });

    it('10 columns all resized - the 64px floor cannot fit, so every value stays >= 1 and the row still sums to 584', async () => {
      const doc = buildDoc([
        headerRow(Array.from({ length: 10 }, (_, i) => ({ text: `C${i}`, colwidth: [64] }))),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      expect(widths).toHaveLength(10);
      expect(widths.every((w) => w >= 1)).toBe(true);
      expect(widths.reduce((sum, w) => sum + w, 0)).toBe(584);
    });

    it('11 columns all resized - no width is ever negative', async () => {
      const doc = buildDoc([
        headerRow(Array.from({ length: 11 }, (_, i) => ({ text: `C${i}`, colwidth: [64] }))),
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      expect(widths).toHaveLength(11);
      expect(widths.every((w) => w >= 0)).toBe(true);
      expect(html).not.toMatch(/width="-/);
      expect(widths.reduce((sum, w) => sum + w, 0)).toBe(584);
    });

    it('a colwidth of 0 is treated as unset, not a real width - the table stays evenly distributed', async () => {
      const doc = buildDoc([headerRow([{ text: 'A', colwidth: [0] }, { text: 'B' }])]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();

      expect(html).not.toMatch(/width="\d+"/);
      expect(html).not.toMatch(/(?<!-)width:\d+px/);
    });

    it('a row beneath a rowspan:2 cell gets its widths on the correct (offset) columns', async () => {
      const doc = buildDoc([
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', attrs: { colspan: 1, rowspan: 2, colwidth: [200] }, content: [paragraph('A')] },
            { type: 'tableHeader', attrs: { colspan: 1, rowspan: 1, colwidth: [200] }, content: [paragraph('B')] },
            { type: 'tableHeader', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('C')] },
          ],
        },
        {
          type: 'tableRow',
          // column 0 is occupied by the rowspan:2 cell above - this row's first real cell is grid
          // column 1, not column 0.
          content: [
            { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('D')] },
            { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('E')] },
          ],
        },
      ]);

      const deleditor = new Deleditor(doc);
      const html = await deleditor.render();
      const widths = [...html.matchAll(/width="(\d+)"/g)].map((m) => Number(m[1]));

      // row 0 only: [A=200, B=200, C=184]; row 1 carries no width attrs of its own.
      expect(widths).toEqual([200, 200, 184]);
    });
  });
});

const textNode = (text: string, marks: NonNullable<JSONContent['marks']> = []): JSONContent => ({
  type: 'text',
  text,
  marks: marks.length ? marks : undefined,
});

describe('Deleditor formatting mark and node overrides', () => {
  it('renders a highlight mark to a span with the background colour - and the base marksOrder sort does not drop or throw on an unlisted mark type', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [textNode('Highlighted', [{ type: 'highlight', attrs: { color: '#FFF3B0' } }])],
        },
      ],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toContain('Highlighted');
    expect(html).toMatch(/background-color:#FFF3B0/);
  });

  it('textStyle keeps the base colour behaviour and adds font-size from attrs.fontSize', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            textNode('Sized', [{ type: 'textStyle', attrs: { color: '#123456', fontSize: '24px' } }]),
          ],
        },
      ],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/color:#123456/);
    expect(html).toMatch(/font-size:24px/);
  });

  it('textStyle with no fontSize keeps rendering (base behaviour untouched)', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [textNode('Plain colour', [{ type: 'textStyle', attrs: { color: '#123456' } }])],
        },
      ],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/color:#123456/);
  });

  it('paragraph emits line-height and mso-line-height-rule:exactly from attrs.lineHeight', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { lineHeight: '1.5' }, content: [textNode('Spaced')] }],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/line-height:1\.5/);
    expect(html).toMatch(/mso-line-height-rule:exactly/);
  });

  it('heading emits line-height and mso-line-height-rule:exactly from attrs.lineHeight', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2, lineHeight: '2' }, content: [textNode('Heading')] },
      ],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/line-height:2/);
    expect(html).toMatch(/mso-line-height-rule:exactly/);
  });

  it('paragraph with no lineHeight renders without mso-line-height-rule (base behaviour untouched)', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [textNode('No spacing')] }],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toContain('No spacing');
    expect(html).not.toMatch(/mso-line-height-rule/);
  });

  it('paragraph textAlign justify still passes through the base class unchanged', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { textAlign: 'justify' }, content: [textNode('Justified')] }],
    };

    const deleditor = new Deleditor(doc);
    const html = await deleditor.render();

    expect(html).toMatch(/text-align:justify/);
  });

  it('a paragraph hidden by "Show if" still renders nothing - the lineHeight override does not regress it', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { lineHeight: '1.5', showIfKey: 'isEligible' },
          content: [textNode('Hidden')],
        },
      ],
    };

    const deleditor = new Deleditor(doc);
    deleditor.setPayloadValues({ isEligible: false });
    const html = await deleditor.render();

    expect(html).not.toContain('Hidden');
  });

  it('link renders with the theme colour and underline while preserving href/target/rel', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            textNode('Click here', [
              { type: 'link', attrs: { href: 'https://example.com', target: '_self', rel: 'nofollow' } },
            ]),
          ],
        },
      ],
    };

    const deleditor = new Deleditor(doc);
    // `setTheme` merges into the shared default theme, so the override is put back for later tests.
    deleditor.setTheme({ link: { color: '#2563EB', underline: true } });
    const html = await deleditor.render().finally(() => {
      deleditor.setTheme({ link: { color: DEFAULT_LINK_TEXT_COLOR, underline: false } });
    });

    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('target="_self"');
    expect(html).toContain('rel="nofollow"');
    expect(html).toMatch(/color:#2563EB/);
    // `@react-email/link`'s own default merges `textDecorationLine:'none'` underneath whatever
    // style it's given, so the emitted property is `text-decoration-line`, not the `text-decoration`
    // shorthand - assert the exact property and exactly one decoration declaration in the style.
    const decorationDeclarations = html.match(/text-decoration[a-z-]*:[^;"]+/g) ?? [];

    expect(decorationDeclarations).toEqual(['text-decoration-line:underline']);
  });

  it('leaves links undecorated unless the theme asks for an underline', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [textNode('Click', [{ type: 'link', attrs: { href: 'https://example.com' } }])] },
      ],
    };
    const html = await new Deleditor(doc).render();

    expect(html).not.toContain('underline');
  });
});

describe('Deleditor table borders, cell images and image gaps', () => {
  const tableWithAttrs = (attrs: Record<string, unknown>, rows: JSONContent[]): JSONContent => ({
    type: 'doc',
    content: [{ type: 'table', attrs, content: rows }],
  });

  const image = (attrs: Record<string, unknown> = {}): JSONContent => ({
    type: 'image',
    attrs: { src: 'https://cdn.example.com/a.png', alt: 'A', width: 100, height: 50, ...attrs },
  });

  it('draws the default 1px neutral-70 border (3.9:1 on white) on every header and body cell', async () => {
    const html = await new Deleditor(buildDoc([headerRow([{ text: 'H' }]), bodyRow([{ text: 'B' }])])).render();

    expect(html.match(/border:1px solid #7F8082/g)).toHaveLength(2);
    expect(html).not.toMatch(/#E3E3E3/);
  });

  it('inlines a chosen border colour and width on every cell', async () => {
    const doc = tableWithAttrs({ borderColor: '#4D4E51', borderWidth: 3 }, [
      headerRow([{ text: 'H' }, { text: 'H2' }]),
      bodyRow([{ text: 'B' }, { text: 'B2' }]),
    ]);
    const html = await new Deleditor(doc).render();

    expect(html.match(/border:3px solid #4D4E51/g)).toHaveLength(4);
  });

  it('falls back to the default for a stored border that is not one of the offered values', async () => {
    const doc = tableWithAttrs({ borderColor: 'red;background:url(x)', borderWidth: 40 }, [bodyRow([{ text: 'B' }])]);
    const html = await new Deleditor(doc).render();

    expect(html).toContain('border:1px solid #7F8082');
    expect(html).not.toContain('url(x)');
  });

  it('emits Outlook-safe table markup: presentation table, inline styles, spans on the cell, no layout CSS Word ignores', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        content: [
          { type: 'tableHeader', attrs: { colspan: 2, rowspan: 1, colwidth: null }, content: [paragraph('Merged')] },
        ],
      },
      {
        type: 'tableRow',
        content: [
          { type: 'tableCell', attrs: { colspan: 1, rowspan: 2, colwidth: null }, content: [paragraph('Tall')] },
          { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Top')] },
        ],
      },
      {
        type: 'tableRow',
        content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph('Bottom')] }],
      },
    ]);
    const html = await new Deleditor(doc).render();

    expect(html).toContain('<table role="presentation"');
    expect(html).toMatch(/cellPadding="0"/);
    expect(html).toMatch(/cellSpacing="0"/);
    expect(html).toContain('colSpan="2"');
    expect(html).toContain('rowSpan="2"');
    expect(html).toMatch(/<td[^>]*style="[^"]*padding:8px 12px/);
    expect(html).not.toMatch(/display:(flex|grid)|<div[^>]*class=.*tableWrapper/);
  });

  it('renders an image placed inside a table cell as an <img> within that <td>', async () => {
    const doc = buildDoc([
      {
        type: 'tableRow',
        content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [image(), paragraph('Caption')] }],
      },
    ]);
    const html = await new Deleditor(doc).render();
    const cellStart = html.indexOf('colSpan="1"');

    expect(cellStart).toBeGreaterThan(-1);
    expect(html.indexOf('<img', cellStart)).toBeGreaterThan(cellStart);
    expect(html.indexOf('src="https://cdn.example.com/a.png"', cellStart)).toBeGreaterThan(cellStart);
    expect(html.indexOf('Caption', cellStart)).toBeGreaterThan(html.indexOf('<img', cellStart));
  });

  it('keeps the default 32px under an image by default and applies a stored whole-pixel gap', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [image({ 'data-gap-below': 8 }), image(), paragraph('After')],
    };
    const html = await new Deleditor(doc).render();

    expect(html).toContain('margin-bottom:8px');
    expect(html).toContain('margin-bottom:32px');
  });

  it('ignores a gap that is not one of the offered whole-pixel values', async () => {
    const doc: JSONContent = { type: 'doc', content: [image({ 'data-gap-below': 7.5 }), paragraph('After')] };
    const html = await new Deleditor(doc).render();

    expect(html).not.toContain('margin-bottom:7.5px');
    expect(html).toContain('margin-bottom:32px');
  });
});

describe('Deleditor list alignment', () => {
  const listItem = (text: string): JSONContent => ({ type: 'listItem', content: [paragraph(text)] });

  it('gives an ordered list the same full-width container as a bullet list so neither is centred in from the edge', async () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'orderedList', content: [listItem('One')] },
        { type: 'bulletList', content: [listItem('Two')] },
      ],
    };
    const html = await new Deleditor(doc).render();
    const tables = html.match(/<table[^>]*max-width:100%[^>]*>/g) ?? [];

    expect(tables).toHaveLength(2);
    expect(html).not.toContain('max-width:37.5em');
  });
});
