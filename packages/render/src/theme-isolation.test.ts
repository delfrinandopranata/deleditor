import { Deleditor } from './deleditor';
import { DEFAULT_RENDERER_THEME } from './theme';

describe('theme isolation', () => {
  it('does not let one setTheme change the shared default', () => {
    const before = structuredClone(DEFAULT_RENDERER_THEME);

    const first = new Deleditor({ type: 'doc', content: [] });
    first.setTheme({ link: { color: '#123456' } });

    expect(DEFAULT_RENDERER_THEME).toEqual(before);
  });

  it('does not leak one renderer\'s theme into the next', () => {
    const themed = new Deleditor({ type: 'doc', content: [] });
    themed.setTheme({ link: { color: '#123456' } });

    const untouched = new Deleditor({ type: 'doc', content: [] });
    untouched.setTheme({});

    expect(untouched.config.theme?.link?.color).toBe(
      DEFAULT_RENDERER_THEME.link?.color
    );
    expect(untouched.config.theme?.link?.color).not.toBe('#123456');
  });
});
