// WritingsIndex —— the /writings landing page. time-desc lead + archive
// list + tag chip filter + infinite scroll (WritingsScrollLoader).
//
// `?tag=<name>` goes through URLSearchParams (genuinely shareable); writings
// go through zustand. Design sourced from blog.js IndexView.

'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { useCorpusHref } from '@/lib/corpus/use-corpus-href';
import type { WritingView } from '@/lib/api/public';
import { WritingsScrollLoader } from '@/components/writings/WritingsScrollLoader';
import { WritingCardLead, WritingRow } from '@/components/writings/WritingCards';
import { FloatingChatDock } from '@standmeet/sdk';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import { useWritingsFeed } from '@/lib/writings/use-writings-feed';

interface Props {
  initialWritings: WritingView[];
  initialCursor?: string;
  // handle —— the owner's name, for "an AI answers from what {handle} has written".
  handle: string;
}

export function WritingsIndex({ initialWritings, initialCursor, handle }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const activeTag = params.get('tag');
  const feed = useWritingsFeed();
  useFeedHydration(initialWritings, initialCursor);
  const filtered = filterByTag(feed.writings, activeTag);
  const pickTag = (t: string | null) => navigateTag(router, t);
  return (
    <div className="min-h-screen bg-(--color-paper) text-(--color-ink) font-serif">
      <SessionStrip />
      <main className="w-full pt-12 pb-24">
        <WritingsIndexHeader
          writings={feed.writings}
          activeTag={activeTag}
          onPickTag={pickTag}
          filteredCount={filtered.length}
        />
        <WritingsIndexBody activeTag={activeTag} writings={filtered} onPickTag={pickTag} />
        <WritingsScrollLoader done={feed.done} loading={feed.loading} onHit={feed.loadMore} />
        <AskCorpusCTA hasWritings={feed.writings.length > 0} handle={handle} />
        <RecommendedRail writings={feed.writings} />
      </main>
      <FloatingChatDock />
    </div>
  );
}

// AskCorpusCTA —— the "or skip the reading" at the end of the writings
// index, pointing the visitor back to `/` to chat with the AI directly;
// shown only when there are articles (an empty corpus shows no pointer).
// Design source: the closing section of docs/design/project/blog.js
// IndexView.
function AskCorpusCTA({ hasWritings, handle }: { hasWritings: boolean; handle: string }) {
  const t = useTranslations('writings.index');
  return hasWritings ? (
    <section className="mt-24 pt-8 border-t border-(--color-rule)">
      <div className="grid grid-cols-1 lg:grid-cols-9 gap-x-(--grid-gutter) gap-y-8 items-baseline">
        <div className="lg:col-span-5 min-w-0">
          <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
            {t('orSkipTheReading')}
          </h2>
          <h3 className="font-serif text-(--color-ink) text-display tracking-[-0.012em] font-normal">
            {t('askHeading')}<span className="text-(--color-ink)">.</span>
          </h3>
          <p className="font-serif text-body text-(--color-muted) mt-3">
            {t('askBody', { handle })}
          </p>
        </div>
        <div className="lg:col-span-4 min-w-0">
          <Link
            href="/"
            className="sm-hit inline-flex items-center mono text-meta tracking-[0.16em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2 transition-colors"
          >
            <span data-testid="writings-ask-cta" className="sm-g-next">{t('openTheChat')}</span>
          </Link>
        </div>
      </div>
    </section>
  ) : null;
}

function RecommendedRail({ writings }: { writings: WritingView[] }) {
  const t = useTranslations('writings.index');
  const recommended = writings.slice(0, 2);
  return recommended.length >= 2 ? (
    <section className="mt-16 pt-8 border-t border-(--color-rule)">
      <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-5">
        {t('ifYouOnlyReadTwo')}
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-12 lg:grid-cols-9 gap-x-(--grid-gutter) gap-y-6">
        {recommended.map((w) => (
          <RecommendedCard key={w.slug} writing={w} />
        ))}
      </div>
    </section>
  ) : null;
}

function RecommendedCard({ writing }: { writing: WritingView }) {
  const t = useTranslations('writings.common');
  const href = useCorpusHref();
  return (
    <Link
      href={href({ genre: 'writing', slug: writing.slug })}
      // A rule above, no box: a box's padding would start the title off the column line.
      className="sm-hit block md:col-span-6 lg:col-span-4 min-w-0 border-t border-(--color-rule) pt-4 hover:border-(--color-ink) transition-colors"
    >
      <h3 className="font-serif text-lead text-(--color-ink) font-normal mb-2">
        {writing.title}
      </h3>
      <p className="font-serif text-small text-(--color-muted) line-clamp-2">{writing.excerpt}</p>
      <div className="mono text-meta tracking-[0.12em] text-(--color-faint) mt-3">
        {t('readMinutes', { minutes: writing.read_minutes })}
      </div>
    </Link>
  );
}

function filterByTag(writings: WritingView[], tag: string | null): WritingView[] {
  return tag ? writings.filter((w) => w.tags.includes(tag)) : writings;
}

function useFeedHydration(initialWritings: WritingView[], initialCursor?: string) {
  const hydrate = useWritingsFeed((s) => s.hydrate);
  useEffect(() => {
    hydrate(initialWritings, initialCursor);
  }, [initialWritings, initialCursor, hydrate]);
}

function navigateTag(router: ReturnType<typeof useRouter>, tag: string | null) {
  const qs = new URLSearchParams();
  tag && qs.set('tag', tag);
  const suffix = qs.toString();
  router.push('/writings' + (suffix ? '?' + suffix : ''));
}

function WritingsIndexHeader({
  writings, activeTag, onPickTag, filteredCount,
}: {
  writings: WritingView[];
  activeTag: string | null;
  filteredCount: number;
  onPickTag: (t: string | null) => void;
}) {
  return (
    // No top padding: main's pt-12 is the one step down to the eyebrow, level with the rail (/wiki too).
    <section className="pb-8 border-b border-(--color-rule)">
      <WritingsTitleBlock />
      <WritingsTagBar
        writings={writings}
        activeTag={activeTag}
        filteredCount={filteredCount}
        onPickTag={onPickTag}
      />
    </section>
  );
}

function WritingsTitleBlock() {
  const t = useTranslations('writings.index');
  return (
    <>
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-5">{t('essays')}</div>
      <h1 className="font-serif text-(--color-ink) text-hero font-[380] tracking-[-0.022em]">
        {t('title')}<span className="text-(--color-ink)">.</span>
      </h1>
      <p className="italic text-(--color-muted) mt-5 max-w-[34em] text-lead font-[380]">
        {t('lede')}
      </p>
    </>
  );
}

function WritingsTagBar({
  writings, activeTag, filteredCount, onPickTag,
}: {
  writings: WritingView[];
  activeTag: string | null;
  filteredCount: number;
  onPickTag: (t: string | null) => void;
}) {
  const t = useTranslations('writings.index');
  // clear hides itself once no tag is picked: focus goes to the first chip ("all"), never <body>.
  const chips = useRef<HTMLDivElement>(null);
  const clear = () => { onPickTag(null); chips.current?.querySelector('button')?.focus(); };
  return (
    <div className="mt-8">
      {/* The kicker sits farther from the chips (16px) than the chips sit from each other (8px). */}
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-4 flex items-baseline justify-between flex-wrap gap-2">
        <span>{t('browseByTag')}</span>
        <ClearTagButton
          activeTag={activeTag}
          filteredCount={filteredCount}
          totalCount={writings.length}
          onClear={clear}
        />
      </div>
      <div ref={chips}><TagChipRow writings={writings} active={activeTag} onPick={onPickTag} /></div>
    </div>
  );
}

function ClearTagButton({
  activeTag, filteredCount, totalCount, onClear,
}: {
  activeTag: string | null;
  filteredCount: number;
  totalCount: number;
  onClear: () => void;
}) {
  const t = useTranslations('writings.index');
  // The count is a status line of its own (always mounted, so a change is read); the button keeps
  // fixed words and only clears. The button stays mounted (visibility:hidden with no tag, which
  // also takes it out of focus and the a11y tree), so its row keeps one height and the chips below
  // never move when a tag is picked.
  return (
    <span className="inline-flex items-baseline gap-x-4 lowercase tracking-[0.06em] text-meta">
      <span role="status" className="text-(--color-muted)">
        {activeTag ? t('showing', { filtered: filteredCount, total: totalCount }) : null}
      </span>
      <button
        type="button"
        onClick={onClear}
        className={`sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4 hover:decoration-2 ${activeTag ? '' : 'invisible'}`}
      >
        {t('clear')}
      </button>
    </span>
  );
}

function TagChipRow({
  writings, active, onPick,
}: {
  writings: WritingView[];
  active: string | null;
  onPick: (t: string | null) => void;
}) {
  const t = useTranslations('writings.index');
  const counts = countTags(writings);
  const tags = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return (
    <div className="flex flex-wrap items-baseline gap-2" data-testid="writings-tag-row">
      <ChipButton active={!active} onClick={() => onPick(null)}>
        {t('all')} <span className={COUNT_CLS}>{writings.length}</span>
      </ChipButton>
      {tags.map((tag) => (
        <ChipButton
          key={tag}
          active={active === tag}
          testid={`writings-tag-${tag}`}
          onClick={() => onPick(active === tag ? null : tag)}
        >
          {tag} <span className={COUNT_CLS}>{counts.get(tag) ?? 0}</span>
        </ChipButton>
      ))}
    </div>
  );
}

function countTags(writings: WritingView[]): Map<string, number> {
  const counts = new Map<string, number>();
  writings.forEach((w) => w.tags.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
  return counts;
}

// A chip's count: solid faint text, never opacity on text (round 16 F5). On the picked chip (ink
// ground, aria-pressed) faint has no contrast, so the count turns paper there.
const COUNT_CLS = 'ml-1 tabular-nums text-(--color-faint) group-aria-pressed:text-(--color-paper)';

function ChipButton({
  active, onClick, testid, children,
}: { active: boolean; onClick: () => void; testid?: string; children: React.ReactNode }) {
  const cls = active
    ? 'bg-(--color-ink) text-(--color-paper) border-(--color-ink)'
    : 'text-(--color-muted) border-(--color-rule) hover:text-(--color-ink)';
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      aria-pressed={active}
      className={`group sm-hit inline-flex items-center mono text-meta tracking-[0.05em] uppercase border px-2 py-1 rounded-[2px] ${cls}`}
    >
      {children}
    </button>
  );
}

function WritingsIndexBody({
  activeTag, writings, onPickTag,
}: {
  activeTag: string | null;
  writings: WritingView[];
  onPickTag: (t: string | null) => void;
}) {
  return writings.length === 0
    ? <EmptyState />
    : <PopulatedBody activeTag={activeTag} writings={writings} onPickTag={onPickTag} />;
}

function EmptyState() {
  const t = useTranslations('writings.index');
  return (
    <section className="py-24 text-center" data-testid="writings-empty">
      <p className="italic text-(--color-muted) text-lead">{t('empty')}</p>
    </section>
  );
}

function PopulatedBody({
  activeTag, writings, onPickTag,
}: {
  activeTag: string | null;
  writings: WritingView[];
  onPickTag: (t: string | null) => void;
}) {
  return activeTag
    ? <FilteredList tag={activeTag} writings={writings} />
    : <LeadAndArchive writings={writings} onPickTag={onPickTag} />;
}

function LeadAndArchive({
  writings, onPickTag,
}: {
  writings: WritingView[];
  onPickTag: (t: string) => void;
}) {
  const lead = writings[0];
  return lead
    ? <LeadAndArchiveContent lead={lead} rest={writings.slice(1)} onPickTag={onPickTag} />
    : <EmptyState />;
}

function LeadAndArchiveContent({
  lead, rest, onPickTag,
}: {
  lead: WritingView;
  rest: WritingView[];
  onPickTag: (tag: string) => void;
}) {
  const t = useTranslations('writings.index');
  return (
    <>
      <section className="pt-12">
        <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-8">{t('mostRecent')}</h2>
        <WritingCardLead writing={lead} onPickTag={onPickTag} />
      </section>
      <section className="mt-4">
        <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">{t('archive')}</h2>
        {rest.map((w, i) => <WritingRow key={w.slug} writing={w} idx={i + 2} />)}
      </section>
    </>
  );
}

function FilteredList({ tag, writings }: { tag: string; writings: WritingView[] }) {
  const t = useTranslations('writings.index');
  return (
    <section className="pt-12">
      <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2 flex items-baseline gap-3">
        <span>{t('filteredBy')}</span>
        <span className="text-(--color-muted)">#{tag}</span>
        <span className="text-(--color-faint)">·</span>
        <span className="tabular-nums">
          {t('essayCount', { count: writings.length })}
        </span>
      </h2>
      <div>
        {writings.map((w, i) => <WritingRow key={w.slug} writing={w} idx={i + 1} />)}
      </div>
    </section>
  );
}
