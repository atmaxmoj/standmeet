// /output/<slug> -- SEO landing for a polished output entry.
//
// The "output" layer of raw -> wiki -> output: the finished layer that can be quoted
// verbatim in a conversation. SSR fetches /api/v1/output/:slug; 404 falls through to
// Next's not-found. <head> adds og:title / og:description / canonical.

import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';

import type { OutputLandingView } from '@standmeet/sdk-core';

import { stampWith } from '@/lib/ui/format-time';

import { ChatMarkdown, FloatingChatDock } from '@standmeet/sdk';
import { CorpusContent } from '@/components/page/CorpusContent';
import { Attachments, CoverImage } from '@/components/visitor/CorpusMedia';
import { coverURL, expandBody } from '@/lib/corpus/media';
import { AskAboutThis } from '@/components/visitor/AskAboutThis';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { ReaderAboutCard } from '@/components/visitor/ReaderAboutCard';
import { RestrictedDoc } from '@/components/visitor/RestrictedDoc';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import { fetchInstance } from '@/lib/api/instance';
import { fetchOutputLanding } from '@/lib/api/public';
import { instanceAskTier, type AskTier } from '@/lib/visitor/ask-tier';

import styles from '@/app/output/[...path]/output-hero.module.css';

// catch-all [...path]: path can contain `/`-separated segments.
type Params = { path: string[] };

export async function generateMetadata(
  { params }: { params: Promise<Params> },
): Promise<Metadata> {
  const { path } = await params;
  const [out, t] = await Promise.all([
    fetchOutputLanding(path.join('/')), getTranslations('visitor.restrictedDoc'),
  ]);
  return out ? {
    title: out.title,
    description: out.excerpt || out.body.slice(0, 160),
    openGraph: {
      title: out.title,
      description: out.excerpt,
      type: 'article',
    },
  } : { title: t('lockedTitle', { kind: t('kindOutput') }) };
}

export default async function OutputLandingPage({ params }: { params: Promise<Params> }) {
  const { path } = await params;
  const out = await fetchOutputLanding(path.join('/'));
  const instance = await fetchInstance();
  // Every use of the owner on this page is a sentence ("a finished piece by Nora"): the first name.
  const handle = ownerFirstName(instance.name, instance.handle);
  return out
    ? <OutputLandingContent out={out} handle={handle} slug={path.join('/')} askTier={instanceAskTier(instance.public_chat)} />
    : <RestrictedDoc genre="output" slug={path.join('/')} handle={handle} />;
}

function OutputLandingContent({ out, handle, slug, askTier }: {
  out: OutputLandingView;
  handle: string;
  slug: string;
  askTier: AskTier;
}) {
  return (
    <>
      <SessionStrip />
      <main className="pb-24">
        <OutputCoverHero
          title={out.title} handle={handle} updatedAt={out.updated_at}
          coverURL={coverURL(out.cover_image_asset_id, out.asset_urls)}
          headline={out.cover_headline ?? ''}
          hue={out.cover_hue ?? ''}
        />
        <article className="sm-span-6 py-16" data-testid="output-landing">
          <PageHeader />
          <Breadcrumb slug={slug} title={out.title} />
          <PDFPreviewCard />
          <OutputBody body={expandBody(out.body, out.asset_urls)} />
          <Attachments assets={out.assets} testid="output-attachments" />
          <ReaderAboutCard genre="output" handle={handle} />
        </article>
        <AskAboutThis title={out.title} kind="output" owner={handle} tier={askTier} />
      </main>
      <FloatingChatDock docContext={{ title: out.title, path: slug, genre: 'output' }} />
    </>
  );
}

// OutputCoverHero -- renders the owner's cover image if set, otherwise the original
// flat background color. The headline prefers the line the owner wrote to overlay the
// image; falls back to the title when unset.
//
// The third piece of the hero trio (the hue) previously had **no render slot** on this
// path: the owner picked "acid" in the editor, the backend stored it and the payload
// carried it, but the output hero always rendered a fixed background color (F-L-34).
// If the owner never picked one it stays that same flat color -- unlike the wiki hero,
// this one carries the title and date, so it isn't a shell that "shouldn't exist when unset".
async function OutputCoverHero({ title, handle, updatedAt, coverURL: cover, headline, hue }: {
  title: string; handle: string; updatedAt: string;
  coverURL?: string; headline: string; hue: string;
}) {
  const t = await getTranslations('reader');
  const format = await getFormatter();
  return (
    <div
      className={`relative border-b border-(--color-rule) bg-(--color-surface)/40 py-16 overflow-hidden ${styles['hero']}`}
      data-hue={hue}
      data-testid="output-cover"
    >
      <CoverImage url={cover} testid="output-cover-image" />
      {/* The same columns as the document under it (4–9), so headline and body share a left edge. */}
      <div className="relative sm-span-6">
        <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-4 flex items-baseline gap-2">
          <span>{t('output.kicker', { handle })}</span>
          <span className="border border-(--color-rule) px-2 py-1 text-meta">{t('output.polished')}</span>
        </div>
        <h1
          className="font-serif text-hero text-(--color-ink) font-normal tracking-[-0.02em] mb-4"
          data-testid="output-cover-headline"
        >
          {headline || title}
        </h1>
        <p className="mono text-meta tracking-[0.12em] text-(--color-faint) mt-2">
          {t('output.updated', { date: stampWith(updatedAt, (d) => format.dateTime(d, { dateStyle: 'medium' })) })}
        </p>
      </div>
    </div>
  );
}

async function PDFPreviewCard() {
  const t = await getTranslations('reader');
  return (
    <div className="border border-(--color-rule) rounded-[3px] bg-(--color-surface)/60 mb-12 aspect-[8.5/11] w-[calc(2*var(--grid-col)+var(--grid-gutter))] max-w-full flex items-center justify-center">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">{t('output.pdfPreview')}</span>
    </div>
  );
}

// The crumb names the piece by its title, not its slug (C3: a visitor reads words, not paths).
// It links nowhere: "← home" above is the one parent; /writings lists essays, not outputs.
async function Breadcrumb({ slug, title }: { slug: string; title: string }) {
  const t = await getTranslations('reader');
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-6 flex items-baseline gap-2 flex-wrap">
      <span className="text-(--color-ink)">{t('output.breadcrumbCurrent', { slug, title })}</span>
    </div>
  );
}

async function PageHeader() {
  // #39: a finished piece has no index (/writings lists essays, not outputs), so the readable page
  // goes home, the same back link as the locked page (RestrictedDoc), from the same key.
  const t = await getTranslations('visitor.restrictedDoc');
  return (
    <div className="mb-12">
      <Link href="/" className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4">
        <span className="sm-g-back">{t('home')}</span>
      </Link>
    </div>
  );
}

function OutputBody({ body }: { body: string }) {
  return (
    <div className="reading" data-testid="output-body">
      <CorpusContent>
        <ChatMarkdown source={body} />
      </CorpusContent>
    </div>
  );
}

