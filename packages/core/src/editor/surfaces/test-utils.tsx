import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Mounted {
  container: HTMLDivElement;
  rerender: (element: ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
}

/** Mounts through `createRoot` and `act`; the package carries no Testing Library. */
export const mount = async (element: ReactElement): Promise<Mounted> => {
  const container = document.body.appendChild(document.createElement('div'));
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(element);
  });

  return {
    container,
    rerender: async (next) => {
      await act(async () => {
        root.render(next);
      });
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
};

export const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};
