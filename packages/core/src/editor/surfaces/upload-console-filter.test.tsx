import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Mounted, mount } from './test-utils';
import { useUploadConsoleFilter } from './upload-console-filter';

/**
 * The counter behind the filter is module-level mutable state, and correctness depends on exactly one module
 * owning it: two copies patch `console.error` independently, the first unmount restores the wrong function,
 * and the session is left with a permanently wrapped `console.error`. The identity assertions are what catch
 * that, and they only mean anything because several editors on one screen are ordinary.
 */

const DROP_ZONE_ERROR = 'Error uploading image:';
const PLUGIN_ERROR = 'Image upload failed';

const Editor = () => {
  useUploadConsoleFilter();

  return null;
};

let realConsoleError: typeof console.error;
let baseConsoleError: ReturnType<typeof vi.fn>;
const open: Mounted[] = [];

const mountEditor = async () => {
  const mounted = await mount(<Editor />);

  open.push(mounted);

  return mounted;
};

beforeEach(() => {
  realConsoleError = console.error;
  baseConsoleError = vi.fn();
  console.error = baseConsoleError;
});

afterEach(async () => {
  await Promise.all(open.splice(0).map((mounted) => mounted.unmount()));
  console.error = realConsoleError;
});

describe('upload console filter', () => {
  it('swallows both upload messages while an editor is mounted', async () => {
    await mountEditor();

    expect(console.error).not.toBe(baseConsoleError);

    console.error(PLUGIN_ERROR, new Error('boom'));
    console.error(DROP_ZONE_ERROR, new Error('boom'));

    expect(baseConsoleError).not.toHaveBeenCalled();
  });

  it('passes every other message through untouched', async () => {
    await mountEditor();

    console.error('Warning: something else entirely', 1);

    expect(baseConsoleError).toHaveBeenCalledWith('Warning: something else entirely', 1);
  });

  it('restores the original console.error when the last editor unmounts', async () => {
    const mounted = await mountEditor();

    await mounted.unmount();
    open.splice(open.indexOf(mounted), 1);

    expect(console.error).toBe(baseConsoleError);
  });

  it('keeps the filter installed while a second editor is still mounted', async () => {
    const first = await mountEditor();
    const second = await mountEditor();

    await first.unmount();
    open.splice(open.indexOf(first), 1);

    expect(console.error).not.toBe(baseConsoleError);

    console.error(PLUGIN_ERROR, new Error('boom'));

    expect(baseConsoleError).not.toHaveBeenCalled();

    await second.unmount();
    open.splice(open.indexOf(second), 1);

    expect(console.error).toBe(baseConsoleError);
  });
});
