// /wiki — the wiki's index entry (reader style). Left 240px wiki tree sidebar
// (sticky, scrolls on its own) + main column lists the root entries. A document
// page's "<- wiki" comes back here (each doc kind returns to its own kind,
// no longer unified back to writing).
//
// Data: GET /api/v1/wiki-tree (no parent = roots), public (no token) returns
// published only.

import { getTranslations } from 'next-intl/server';

import { WikiIndexRoots } from '@/components/visitor/WikiIndexRoots';
import { fetchWikiLanding, fetchWikiTree, fetchWikiTreeStats } from '@/lib/api/public';
import type { TreeNode } from '@/lib/corpus/tree';
import { parseWikiLanding } from '@/lib/visitor/wiki-landing';
import { titled } from '@/lib/page-metadata';

export const dynamic = 'force-dynamic';
// The index's own heading names the tab too.
export const generateMetadata = titled('reader', 'wiki.indexHeading');

export default async function WikiIndexPage() {
  // instance / top bar are fetched by layout — this page only needs its own data.
  const [roots, stats, t] = await Promise.all([
    fetchWikiTree('', ''), fetchWikiTreeStats(), getTranslations('reader'),
  ]);
  const excerpts = await rootExcerpts(roots);
  // Top bar / session strip / tree all live in `wiki/layout.tsx` — they don't
  // remount across articles and don't scroll with the body. This page only
  // renders its own content.
  return (
    <div className="pt-12 pb-24">
      <div className="smallcaps mb-2">{t('wiki.indexKicker')}</div>
      <h1 className="font-serif text-(--color-ink) text-hero font-[380] tracking-[-0.02em] mb-8 text-pretty">
        {t('wiki.indexHeading')}
      </h1>
      {/* The SSR copy is the anonymous view (SEO needs it); the invited-visitor
          copy is refetched client-side with a token (F-L-14). */}
      <WikiIndexRoots roots={roots} stats={stats} excerpts={excerpts} />
    </div>
  );
}

// rootExcerpts —— each root note's one-line summary (its excerpt), so a reader can tell which note
// answers them before opening one. The tree carries titles only; the landing carries the excerpt.
// ponytail: one landing fetch per root note; a tree field for the excerpt if roots grow past a few dozen.
async function rootExcerpts(roots: readonly TreeNode[]): Promise<Record<string, string>> {
  const pairs = await Promise.all(roots.map(async (n) => {
    const raw: unknown = await fetchWikiLanding(n.path).catch(() => null);
    return [n.path, parseWikiLanding(raw)?.excerpt ?? ''] as const;
  }));
  return Object.fromEntries(pairs);
}
