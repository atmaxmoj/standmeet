// WritingArticle —— a single article; Stripe-Press-style density (680px
// single column / 21px font size / 1.65 line height). Private articles are
// locked per visibility.
//
// Body comes from body_md (GitHub-flavored markdown), rendered by
// react-markdown + remark-gfm; each element gets standmeet font / size /
// spacing via the components prop (see WritingArticleMarkdown.tsx),
// pixel-for-pixel matching the design against the old 3-block version.
//
// I.2: 'use client' lets react-markdown + rehype-katex + lazy MermaidBlock
// run in a client context (lazy can't render on the server). Next.js still
// SSRs the first-paint HTML — only the component tree is now client; SEO is
// unaffected (metadata comes from generateMetadata at the page.tsx layer,
// separate from component rendering).

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';

import { useCorpusHref } from '@/lib/corpus/use-corpus-href';
import type { BacklinkRef, WritingView } from '@/lib/api/public';
import { Cover } from '@/components/writings/Cover';
import { usePublished } from '@/components/writings/WritingCards';
import { CorpusContent } from '@/components/page/CorpusContent';
import { markdownComponents, markdownStyles } from '@/components/writings/WritingArticleMarkdown';
import { AskAboutThis } from '@/components/visitor/AskAboutThis';
import {
  CORPUS_REMARK_PLUGINS, FloatingChatDock, escapeCurrencyDollars, promoteDisplayMath,
} from '@standmeet/sdk';
import { contentLang, LanguageSwitch } from '@/components/visitor/LanguageSwitch';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import { expandBody } from '@/lib/corpus/media';
import type { AskTier } from '@/lib/visitor/ask-tier';

interface Props {
  writing: WritingView;
  // handle —— the owner's name, for "{handle} shares this essay…" on the locked page.
  handle: string;
  // askTier —— who can ask with no code (lib/visitor/ask-tier.ts), for the follow-up row.
  askTier: AskTier;
}

export function WritingArticle({ writing, handle, askTier }: Props) {
  return isLocked(writing)
    ? <LockedView writing={writing} handle={handle} />
    : <UnlockedView writing={writing} handle={handle} askTier={askTier} />;
}

function isLocked(writing: WritingView): boolean {
  return writing.visibility === 'private' && writing.body_md.trim() === '';
}

function UnlockedView({ writing, handle, askTier }: { writing: WritingView; handle: string; askTier: AskTier }) {
  const t = useTranslations('writings.article');
  const assetURLs = writing.asset_urls ?? {};
  const date = usePublished(writing.published_at);
  return (
    <div className="min-h-screen bg-(--color-paper) text-(--color-ink) font-serif">
      <SessionStrip />
      {/* The way back is the page's breadcrumb ("← essays"); a second back link here said it twice. */}
      {/* A <div>, not <main>: ReaderLayout's <main> already holds this article (one main per page). */}
      <div className="pb-24">
        <div className="sm-span-10 mt-6 mb-12">
          <Cover
            cover={writing}
            assetURLs={assetURLs}
            no={t('coverNo', { date })}
          />
        </div>
        <ArticleHeader writing={writing} />
        <Body bodyMD={writing.body_md} assetURLs={assetURLs} lang={writing.lang} />
        <Backlinks refs={writing.backlinks ?? []} />
        <AskAboutThis title={writing.title} kind="essay" owner={handle} tier={askTier} />
      </div>
      <FloatingChatDock docContext={{ title: writing.title, path: writing.slug, genre: 'writing' }} />
    </div>
  );
}

// Backlinks —— "linked from" section; lists other published writings that
// reference this one via [[X]]. Renders nothing when empty.
function Backlinks({ refs }: { refs: BacklinkRef[] }) {
  const t = useTranslations('writings.article');
  const href = useCorpusHref();
  return refs.length === 0 ? null : (
    <aside
      className="sm-span-6 mt-16 pt-8 border-t border-(--color-rule)"
      data-testid="writing-article-backlinks"
    >
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
        {t('linkedFrom')}
      </div>
      <ul className="font-serif text-lead space-y-2">
        {refs.map((r) => (
          <li key={r.slug} data-testid={`backlink-${r.slug}`}>
            <Link
              href={href({ genre: 'writing', slug: r.slug })}
              className="sm-hit inline-flex items-center text-(--color-ink) hover:underline underline-offset-4"
            >
              {r.title}
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function ArticleHeader({ writing }: { writing: WritingView }) {
  const lang = contentLang(writing.lang);
  return (
    <div className="sm-span-8 mb-12">
      <ArticleMeta writing={writing} />
      <h1
        lang={lang}
        className="font-serif text-(--color-ink) text-hero font-[380] tracking-[-0.022em]"
        data-testid="writing-article-title"
      >
        {writing.title}
      </h1>
      <p lang={lang} className="italic text-(--color-muted) mt-6 sm-w-7 text-lead font-[380]">
        {writing.excerpt}
      </p>
      {/* Language switcher for multi-language writings. It **shares the same
          component** as the wiki reader — that surface always had it, this
          one never did, so a reader hit a dead end on whichever version they
          landed on first (F-R-6). The component renders nothing when there
          are fewer than two languages.

          Right-alignment is decided by **whoever places it**, not baked into
          the component: the same switcher is also used by the wiki reader,
          whose layout is a different matter. The component owns "what to
          switch"; placement belongs to its caller. */}
      <div className="mt-5 flex justify-end">
        <LanguageSwitch
          languages={writing.languages ?? []}
          current={writing.lang ?? ''}
        />
      </div>
    </div>
  );
}

function ArticleMeta({ writing }: { writing: WritingView }) {
  const t = useTranslations('writings.common');
  const date = usePublished(writing.published_at);
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-4 flex items-baseline gap-3 flex-wrap">
      <span>{date}</span>
      <span className="text-(--color-faint)">·</span>
      <span>{t('readMinutes', { minutes: writing.read_minutes })}</span>
      {writing.tags.map((t) => <TagLink key={t} tag={t} />)}
    </div>
  );
}

function TagLink({ tag }: { tag: string }) {
  return (
    <Link
      href={`/writings?tag=${encodeURIComponent(tag)}`}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.05em] uppercase border border-(--color-rule) text-(--color-muted) px-2 py-1 ml-1 rounded-[2px] hover:text-(--color-ink)"
    >
      #{tag}
    </Link>
  );
}

function Body({ bodyMD, assetURLs, lang }: { bodyMD: string; assetURLs: Record<string, string>; lang?: string | null }) {
  // Expand standmeet-asset:<id> URIs → presigned URLs before feeding
  // react-markdown. react-markdown's default urlTransform strips
  // non-standard schemes (XSS protection); converting to an https URL first
  // avoids tripping that rule. Orphan tracking runs on body_md
  // (source-of-truth); rendering is a view-only transform.
  // promoteDisplayMath: promotes single-line `$$…$$` (the Obsidian /
  // real-vault convention) into fenced form → display math (F-R-3).
  // escapeCurrencyDollars: renders amounts like $100/$200 literally, so
  // remark-math doesn't swallow them as formulas.
  // expandBody is the shared step from the corpus module (URI → accessible
  // address). The two wrapping calls are math-typesetting handling specific
  // to writings, and stay here.
  const rendered = escapeCurrencyDollars(promoteDisplayMath(expandBody(bodyMD, assetURLs)));
  return (
    <article
      lang={contentLang(lang)}
      className={`sm-span-6 text-(--color-ink) ${markdownStyles.body}`}
      data-testid="writing-article-body"
    >
      <CorpusContent>
        {/* The pipeline is **the same one** used by wiki / chat
            (`CORPUS_REMARK_PLUGINS`). This file used to configure its own
            second pipeline (gfm + math only), so the same owner markdown
            rendered two different results across surfaces — Chinese
            `**bold.**` degraded to literal asterisks here while rendering
            correctly on the other surface. */}
        <Markdown
          remarkPlugins={CORPUS_REMARK_PLUGINS}
          rehypePlugins={[rehypeKatex]}
          components={markdownComponents}
        >
          {rendered}
        </Markdown>
      </CorpusContent>
    </article>
  );
}

function LockedView({ writing, handle }: { writing: WritingView; handle: string }) {
  const t = useTranslations('writings.article');
  return (
    <div className="min-h-screen bg-(--color-paper) text-(--color-ink) font-serif">
      <div className="sm-span-8 py-24">
        <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
          {t('privateEssay')}
        </div>
        <h1 className="font-serif text-(--color-ink) text-hero font-[380] tracking-[-0.018em]">
          {writing.title}<span className="text-(--color-ink)">.</span>
        </h1>
        <p className="text-(--color-muted) mt-6 sm-w-6 text-lead">
          {writing.locked_body ?? t('lockedBody', { handle })}
        </p>
        <LockedActions />
      </div>
    </div>
  );
}

function LockedActions() {
  const t = useTranslations('writings');
  return (
    // Someone holding a code comes first (one step to read); someone without one can ask. The way
    // back is the page's breadcrumb ("← essays"); a second back link here said it twice.
    <div className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-3">
      <Link
        href="/gate"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.16em] uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3 hover:bg-(--color-accent) transition-colors"
      >
        <span className="sm-g-next">{t('article.haveCode')}</span>
      </Link>
      <Link
        href="/gate#request"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
      >
        <span className="sm-g-next">{t('article.requestInvite')}</span>
      </Link>
    </div>
  );
}
