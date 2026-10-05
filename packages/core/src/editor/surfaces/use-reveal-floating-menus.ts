import { type RefObject, useEffect } from 'react';

/** The editor's bubble menus are tippy roots and its link popovers are Radix poppers; both float above their node. */
const FLOATING_MENU_SELECTOR = '[data-tippy-root], [data-radix-popper-content-wrapper]';

const REVEAL_MARGIN_PX = 8;

const findScrollParent = (element: HTMLElement): HTMLElement | null => {
  const parent = element.parentElement;

  if (!parent) return null;

  return /(auto|scroll)/.test(getComputedStyle(parent).overflowY) ? parent : findScrollParent(parent);
};

/**
 * A block near the top of the visible page puts its menu above the scrolling region, where the sticky page
 * header clips it and the link field cannot be reached. The page scrolls the other way by exactly the
 * amount the menu is cut off, once, when the menu appears.
 */
export const useRevealFloatingMenus = (surfaceRef: RefObject<HTMLElement | null>, isEnabled: boolean) => {
  useEffect(() => {
    const surface = surfaceRef.current;

    if (!isEnabled || !surface) return undefined;

    const scrollParent = findScrollParent(surface);

    if (!scrollParent) return undefined;

    let frame = 0;

    // The menus shown on the last pass. Tippy detaches a hidden bubble (or keeps it with `visibility: hidden`
    // at a stale position), so a menu counts as fresh - and is measured - once per showing.
    let revealed = new Set<HTMLElement>();

    const reveal = () => {
      const top = scrollParent.getBoundingClientRect().top + REVEAL_MARGIN_PX;
      const shown = Array.from(surface.querySelectorAll<HTMLElement>(FLOATING_MENU_SELECTOR))
        .filter((menu) => menu.offsetHeight > 0 && getComputedStyle(menu).visibility !== 'hidden');
      const fresh = shown.filter((menu) => !revealed.has(menu));

      revealed = new Set(shown);

      const hiddenBy = Math.max(0, ...fresh.map((menu) => top - menu.getBoundingClientRect().top));

      if (hiddenBy > 0) scrollParent.scrollBy({ top: -hiddenBy });
    };

    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(reveal);
    });

    observer.observe(surface, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'data-state'] });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [isEnabled, surfaceRef]);
};
