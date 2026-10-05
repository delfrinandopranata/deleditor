'use client';

import { BlockGroupItem } from '@/blocks/types';
import { createContext, PropsWithChildren, useContext } from 'react';
import { DEFAULT_SLASH_COMMANDS } from './extensions/slash-command/default-slash-commands';

export const DEFAULT_PLACEHOLDER_URL = 'https://example.com';

export type DeleditorContextType = {
  placeholderUrl?: string;
  blocks?: BlockGroupItem[];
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
