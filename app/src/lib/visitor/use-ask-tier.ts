// use-ask-tier.ts —— the client side of ask-tier.ts: the same askTier rule, read from the page metas
// the root layout emits (the ones the SDK chat reads). null until mount: the metas are read in the
// browser only, so the first render matches the server's.

'use client';

import { useEffect, useState } from 'react';

import { askTier, type AskTier } from '@/lib/visitor/ask-tier';

function metaContent(name: string): string {
  return document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';
}

export function useAskTier(): AskTier | null {
  const [tier, setTier] = useState<AskTier | null>(null);
  useEffect(() => {
    setTier(askTier(metaContent('standmeet-public-chat'), metaContent('standmeet-page-byoai')));
  }, []);
  return tier;
}
