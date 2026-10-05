import { Deleditor } from './deleditor';
import { DEFAULT_RENDERER_THEME } from './theme';

const docWithLink = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
          text: 'a link',
        },
      ],
    },
  ],
};

describe('theme isolation', () => {
  it('does not let one setTheme change the shared default', () => {
    const before = structuredClone(DEFAULT_RENDERER_THEME);

    const themed = new Deleditor({ type: 'doc', content: [] });
    themed.setTheme({ link: { color: '#123456' } });

    expect(DEFAULT_RENDERER_THEME).toEqual(before);
  });

  /**
   * Observed through rendered output rather than internal state: the leak this
   * guards against showed up as a second, unrelated render inheriting the first
   * one's colours for the lifetime of the process.
   */
  it("does not leak one renderer's theme into the next", async () => {
    const themed = new Deleditor(docWithLink);
    themed.setTheme({ link: { color: '#123456' } });
    const themedHtml = await themed.render();

    const untouched = new Deleditor(docWithLink);
    const untouchedHtml = await untouched.render();

    expect(themedHtml).toContain('#123456');
    expect(untouchedHtml).not.toContain('#123456');
  });
});
