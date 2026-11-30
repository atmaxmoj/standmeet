// The /wiki shell —— the one reader shell (components/visitor/ReaderShell), with the wiki tree.
// The two meta tags the SDK <Agent> reads (standmeet-public-chat, standmeet-page-byoai) come from
// the root layout, which emits them for every public page from one rule (lib/visitor/ask-tier.ts).

import type { ReactNode } from 'react';

import { ReaderShell } from '@/components/visitor/ReaderShell';
import { WikiTreeView } from '@/components/visitor/WikiTreeView';
import { fetchWikiTreeStats } from '@/lib/api/public';

export default async function WikiLayout({ children }: { children: ReactNode }) {
  const stats = await fetchWikiTreeStats();
  return <ReaderShell section="notes" tree={<WikiTreeView stats={stats} />}>{children}</ReaderShell>;
}
