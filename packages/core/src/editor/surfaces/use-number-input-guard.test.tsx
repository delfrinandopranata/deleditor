import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type Mounted, mount } from './test-utils';
import { useNumberInputGuard } from './use-number-input-guard';

const Harness = ({ surface }: { surface: HTMLElement }) => {
  useNumberInputGuard({ current: surface }, true);

  return null;
};

describe('useNumberInputGuard', () => {
  let surface: HTMLDivElement;
  let numberInput: HTMLInputElement;
  let textInput: HTMLInputElement;
  let mounted: Mounted;

  beforeEach(async () => {
    surface = document.body.appendChild(document.createElement('div'));
    numberInput = surface.appendChild(document.createElement('input'));
    numberInput.type = 'number';
    textInput = surface.appendChild(document.createElement('input'));
    mounted = await mount(<Harness surface={surface} />);
  });

  afterEach(async () => {
    await mounted.unmount();
    surface.remove();
  });

  /** Whether the key press was stopped from typing into the field. */
  const isBlocked = (target: HTMLInputElement, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

    target.dispatchEvent(event);

    return event.defaultPrevented;
  };

  it.each([',', 'e', 'E', '+', '-'])('stops "%s" being typed into a number field', (key) => {
    expect(isBlocked(numberInput, { key })).toBe(true);
  });

  it('lets the decimal point through, so "333.6" is typed as typed and rounded by the image sizing', () => {
    expect(isBlocked(numberInput, { key: '.' })).toBe(false);
  });

  const isPasteBlocked = (text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });

    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    numberInput.dispatchEvent(event);

    return event.defaultPrevented;
  };

  it('lets a pasted decimal through and stops a pasted sign or letters', () => {
    expect(isPasteBlocked('333.6')).toBe(false);
    expect(isPasteBlocked('-5')).toBe(true);
    expect(isPasteBlocked('1e3')).toBe(true);
  });

  it('lets a digit through', () => {
    expect(isBlocked(numberInput, { key: '5' })).toBe(false);
  });

  it('leaves a text field alone', () => {
    expect(isBlocked(textInput, { key: '.' })).toBe(false);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Alt', { altKey: true }],
  ])('lets %s with "-" or "+" through, so browser zoom works in a number field', (_name, modifier) => {
    expect(isBlocked(numberInput, { key: '-', ...modifier })).toBe(false);
    expect(isBlocked(numberInput, { key: '+', ...modifier })).toBe(false);
  });
});
