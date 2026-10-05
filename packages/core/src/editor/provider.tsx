'use client';

import { BlockGroupItem } from '@/blocks/types';
import { createContext, PropsWithChildren, useContext } from 'react';
import { DEFAULT_SLASH_COMMANDS } from './extensions/slash-command/default-slash-commands';

export const DEFAULT_PLACEHOLDER_URL = 'https://example.com';

/**
 * Limits the editor enforces itself, before it ever calls `uploadImage`. They
 * exist here rather than on the upload extension because the Add Image dialog,
 * the drop handler and the paste handler all have to agree on them.
 */
export interface ImageUploadLimits {
  /** @default 5 */
  maxFileSizeMb?: number;
  /** How many images one submit may carry. @default 10 */
  maxFiles?: number;
  /** @default ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] */
  acceptedMimeTypes?: string[];
  /** Images wider than this are scaled down on insert. @default 600 */
  maxWidthPx?: number;
}

/**
 * Surfaces a message to the reader. The host owns the presentation entirely —
 * the editor never renders a toast of its own, so an app keeps one notification
 * style instead of two.
 */
export type Notify = (notice: {
  message: string;
  level: 'error' | 'success';
}) => void;

export type DeleditorContextType = {
  placeholderUrl?: string;
  blocks?: BlockGroupItem[];
  /**
   * Uploads one image and resolves to the URL it is reachable at. Supplying it
   * is what turns on every image affordance; without it the editor accepts no
   * uploads, because it has nowhere to put them.
   */
  uploadImage?: (file: File) => Promise<string>;
  imageUpload?: ImageUploadLimits;
  notify?: Notify;
};

/** Applied wherever the host leaves `imageUpload` unset or partly set. */
export const DEFAULT_IMAGE_UPLOAD_LIMITS: Required<ImageUploadLimits> = {
  maxFileSizeMb: 5,
  maxFiles: 10,
  acceptedMimeTypes: [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
  ],
  maxWidthPx: 600,
};

export const DeleditorContext = createContext<DeleditorContextType>({
  placeholderUrl: DEFAULT_PLACEHOLDER_URL,
  blocks: DEFAULT_SLASH_COMMANDS,
});

type DeleditorProviderProps = PropsWithChildren<DeleditorContextType>;

export function DeleditorProvider(props: DeleditorProviderProps) {
  const { children, ...defaultValues } = props;

  return (
    <DeleditorContext.Provider value={defaultValues}>
      {children}
    </DeleditorContext.Provider>
  );
}

export function useDeleditorContext() {
  const values = useContext(DeleditorContext);
  if (!values) {
    throw new Error('Missing DeleditorContext.Provider in the component tree');
  }

  return values;
}
