import { type RefObject, useEffect, useState } from 'react';

const BUBBLE_ROOT_SELECTOR = '[data-tippy-root], .tippy-box';

const BUBBLE_BUTTON_SELECTOR = '.tippy-box button';

/** The glyph the text bubble draws on its colour button; no other button in a bubble reads "A". */
const STOCK_TRIGGER_TEXT = 'A';

const HOST_ATTRIBUTE = 'data-text-bubble-host';

/** The element `BubbleMenu` renders inside the tippy content: the one that holds the stock text controls. */
const findStockBubble = (surface: HTMLElement): HTMLElement | null =>
  Array.from(surface.querySelectorAll<HTMLButtonElement>(BUBBLE_BUTTON_SELECTOR))
    .find((button) => button.textContent?.trim() === STOCK_TRIGGER_TEXT)
    ?.closest<HTMLElement>('.tippy-content > *') ?? null;

const findHost = (bubble: HTMLElement): HTMLElement | undefined =>
  Array.from(bubble.children).find((child): child is HTMLElement => child.hasAttribute(HOST_ATTRIBUTE));

const createHost = (bubble: HTMLElement): HTMLElement => {
  const host = document.createElement('span');

  host.setAttribute(HOST_ATTRIBUTE, '');
  host.style.display = 'flex';
  host.style.alignItems = 'center';
  host.style.gap = '2px';
  bubble.prepend(host);

  return host;
};

/**
 * The text bubble draws its own buttons (turn-into, B I U S, code, alignment, lists, link, colour) and takes
 * no prop to swap them, nor to switch the bubble off. Its positioning, show/hide and selection rules are worth
 * keeping, so every stock control is hidden and an empty host is placed in the bubble for `TextBubble` to
 * render the toolbar's own controls into. Tippy detaches the bubble between shows and re-attaches the same
 * element, so the host is kept while the bubble is detached: the controls stay mounted (an armed format painter
 * survives the hide its own target selection causes) and are already sized when the bubble is next measured.
 */
export const useTextBubbleHost = (surfaceRef: RefObject<HTMLElement | null>, isEnabled: boolean): HTMLElement | null => {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const surface = surfaceRef.current;

    if (!isEnabled || !surface) return undefined;

    let frame = 0;

    const syncHost = () => {
      const bubble = findStockBubble(surface);

      if (!bubble) return;

      const next = findHost(bubble) ?? createHost(bubble);

      Array.from(bubble.children, (child) => child !== next && child instanceof HTMLElement
        ? child.style.setProperty('display', 'none')
        : undefined);

      setHost(next);
    };

    const isBubbleNode = (node: Node) =>
      node instanceof Element && (node.matches(BUBBLE_ROOT_SELECTOR) || node.querySelector(BUBBLE_ROOT_SELECTOR) !== null);

    const isBubbleMutation = ({ target, addedNodes, removedNodes }: MutationRecord) =>
      (target instanceof Element && target.closest(BUBBLE_ROOT_SELECTOR) !== null)
      || [...Array.from(addedNodes), ...Array.from(removedNodes)].some(isBubbleNode);

    // The editor surface mutates on every keystroke; only a change inside (or adding/removing) a bubble is
    // worth a look, and a burst of them is read once per frame.
    const observer = new MutationObserver((records) => {
      if (!records.some(isBubbleMutation)) return;

      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(syncHost);
    });

    syncHost();
    observer.observe(surface, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      setHost(null);
    };
  }, [isEnabled, surfaceRef]);

  return host;
};

