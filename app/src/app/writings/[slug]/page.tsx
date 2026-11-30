// /writings/[slug] — single article, reader frame: 240px writing tree sidebar (current
// article highlighted) + main column breadcrumb ancestor chain + article. Frontend renders
// private articles as LockedView based on visibility (only the backend visitor-chat path
// does the real path-glob ACL; this UI layer only decides the lock by visibility).
//
// Design source: reader.html (tree sidebar + pure reading) + blog.js ArticleView.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { WritingCrumb } from '@/components/writings/WritingCrumb';
import { fetchInstance } from '@/lib/api/instance';
import { instanceAskTier } from '@/lib/visitor/ask-tier';
import { fetchWriting, fetchWritingContext } from '@/lib/api/public';
import { WritingArticle } from '@/components/writings/WritingArticle';
import { ReaderLayout } from '@/components/visitor/ReaderLayout';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { WritingTreeAside } from '@/components/writings/WritingTreeAside';
import { TrackVisit } from '@/components/monitor/TrackVisit';
import { wantedContentLang } from '@/i18n/content-lang';
import { siteOrigin, writingMetadata } from '@/lib/share-card';
import type { TreeNode } from '@/lib/corpus/tree';

export const dynamic = 'force-dynamic';

// generateMetadata —— the share card a link previewer reads (lib/share-card), always from the
// English side. A writing that cannot be read keeps the site's card from the root layout.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    return writingMetadata(await fetchWriting(slug, 'en'), await siteOrigin());
  } catch {
    return {};
  }
}

interface PageProps {
  params: Promise<{ slug: string }>;
  // searchParams — `?lang=zh`. Same convention as the wiki reader: for a multilingual
  // article the **server** picks the language up front, so crawlers and agents fetch the
  // actual content instead of both versions being sent with one hidden (F-R-6).
  searchParams: Promise<{ lang?: string }>;
}

export default async function WritingArticlePage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  // Uses the same reader skeleton as wiki (ReaderLayout). This used to have its own
  // hand-rolled flex (tree + `flex-1` body), so the same bug showed up twice: the body
  // only centered within **the leftover space outside the tree** (readers saw a
  // misaligned article), and the tree's cut edge had no continuation cue. Sharing one
  // skeleton means "body centers on viewport" and "cut edge fades" only need to hold in
  // one place.
  const lang = await wantedContentLang(await searchParams);
  try {
    const writing = await fetchWriting(slug, lang);
    const ctx = await fetchWritingContext(slug);
    const instance = await fetchInstance();
    const handle = ownerFirstName(instance.name, instance.handle);
    return (
      <ReaderLayout mainTestId="writing-page" aside={<WritingTreeAside activeSlug={slug} />}>
        {/* view (default): the BROWSER reports this read. The /writings/{slug} fetch behind the
            page is the app's own SSR fetch (tagged internal, skipped by the monitor — public.ts
            ssrFetch), so the beacon is the one real view with the visitor's browser/geo, not a
            phantom, not doubled. read: depth, end and dwell too. */}
        <TrackVisit surface="writings" entityKind="writing" entitySlug={slug} read banner={false} />
        <ReaderBreadcrumb ancestors={ctx.ancestors} current={writing.title} />
        <WritingArticle writing={writing} handle={handle} askTier={instanceAskTier(instance.public_chat)} />
      </ReaderLayout>
    );
  } catch {
    notFound();
  }
}

// ReaderBreadcrumb — ← writing / writing ▸ ancestor chain ▸ current article. Ancestors
// come from context (the published tree); each is clickable back to its own article; the
// current article is plain text.
async function ReaderBreadcrumb({ ancestors, current }: { ancestors: TreeNode[]; current: string }) {
  const t = await getTranslations('writings.breadcrumb');
  return (
    <nav
      aria-label={t('label')}
      className="smallcaps flex items-baseline gap-2 flex-wrap pt-12"
      data-testid="writing-breadcrumb"
    >
      <Link href="/writings" className="sm-hit inline-flex items-center text-(--color-muted) hover:text-(--color-ink)"><span className="sm-g-back">{t('back')}</span></Link>
      {ancestors.map((a) => <WritingCrumb key={a.id} node={a} />)}
      <span className="text-(--color-faint)" aria-hidden="true">{'▸'}</span>
      <span className="text-(--color-ink)">{current}</span>
    </nav>
  );
}

