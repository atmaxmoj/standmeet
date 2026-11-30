// WritingCards —— the lead card + archive row + lead meta used by the
// /writings index. Split out of WritingsIndex to stay under the 350-line cap.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useCorpusHref } from '@/lib/corpus/use-corpus-href';
import { useStamp } from '@/lib/ui/use-stamp';
import type { WritingView } from '@/lib/api/public';
import { Cover } from '@/components/writings/Cover';

export function WritingCardLead({
  writing, onPickTag,
}: { writing: WritingView; onPickTag: (t: string) => void }) {
  const t = useTranslations('writings.cards');
  const href = useCorpusHref();
  const date = usePublished(writing.published_at);
  return (
    <article
      // Beside the tree (columns 1–3) the index is columns 4–12, nine tracks: cover five, words four.
      className="grid grid-cols-1 lg:grid-cols-9 gap-x-(--grid-gutter) gap-y-12 mb-16 group [&>*]:min-w-0 [&>*:last-child]:lg:col-span-4"
      data-writing-card={writing.slug}
    >
      <Link href={href({ genre: 'writing', slug: writing.slug })} className="sm-hit block lg:col-span-5">
        <Cover
          cover={writing}
          assetURLs={writing.asset_urls ?? {}}
          no={t('leadNo', { date })}
        />
      </Link>
      <WritingCardLeadMeta writing={writing} onPickTag={onPickTag} />
    </article>
  );
}

function WritingCardLeadMeta({
  writing, onPickTag,
}: { writing: WritingView; onPickTag: (t: string) => void }) {
  const href = useCorpusHref();
  return (
    <div className="flex flex-col">
      <WritingCardLeadKicker writing={writing} />
      <Link href={href({ genre: 'writing', slug: writing.slug })} className="sm-hit block">
        <h3 className="font-serif text-(--color-ink) group-hover:underline underline-offset-4 transition-colors text-display tracking-[-0.018em] font-normal">
          {writing.title}
        </h3>
      </Link>
      <p className="text-(--color-muted) mt-5 text-lead">
        {writing.excerpt}
      </p>
      <WritingCardLeadTagRow writing={writing} onPickTag={onPickTag} />
    </div>
  );
}

function WritingCardLeadKicker({ writing }: { writing: WritingView }) {
  const t = useTranslations('writings');
  const date = usePublished(writing.published_at);
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3 flex items-baseline gap-3 flex-wrap">
      <span className="text-(--color-ink)">{t('cards.latest')}</span>
      <span className="text-(--color-faint)">·</span>
      <span>{date}</span>
      <span className="text-(--color-faint)">·</span>
      <span>{t('common.readMinutes', { minutes: writing.read_minutes })}</span>
      <LockMark writing={writing} />
    </div>
  );
}

// LockMark —— an essay for people with a code says so in the list, before it is clicked.
function LockMark({ writing }: { writing: WritingView }) {
  const t = useTranslations('writings.common');
  return writing.visibility === 'private' ? (
    <span className="text-(--color-muted)" data-testid="writing-lock-mark">{t('withCode')}</span>
  ) : null;
}

function WritingCardLeadTagRow({
  writing, onPickTag,
}: { writing: WritingView; onPickTag: (tag: string) => void }) {
  const t = useTranslations('writings.common');
  return (
    <div className="mt-6 flex flex-wrap items-baseline gap-2">
      {writing.tags.map((tag) => <TagPill key={tag} tag={tag} onClick={() => onPickTag(tag)} />)}
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) ml-auto">
        {t('read')}
      </span>
    </div>
  );
}

function TagPill({ tag, onClick }: { tag: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.05em] uppercase border border-(--color-rule) text-(--color-muted) px-2 py-1 rounded-[2px] hover:text-(--color-ink)"
    >
      {tag}
    </button>
  );
}

// ROW_CLS —— nine tracks: the number takes one, the words seven, "read" ends on the last.
const ROW_CLS =
  'sm-hit group grid grid-cols-1 lg:grid-cols-9 gap-x-(--grid-gutter) gap-y-2 py-6 border-t border-(--color-rule) '
  + 'items-baseline [&>*]:min-w-0 [&>*:nth-child(2)]:lg:col-span-7';

export function WritingRow({ writing, idx }: { writing: WritingView; idx: number }) {
  const t = useTranslations('writings');
  const href = useCorpusHref();
  return (
    <Link href={href({ genre: 'writing', slug: writing.slug })} className={ROW_CLS}>
      <div
        data-writing-card={writing.slug}
        className="lg:col-span-1 mono text-meta tracking-[0.18em] uppercase text-(--color-muted) tabular-nums"
      >
        {t('cards.no', { n: String(idx).padStart(2, '0') })}
      </div>
      <WritingRowBody writing={writing} />
      <div className="lg:col-span-1 lg:justify-self-end mono text-meta tracking-[0.16em] uppercase text-(--color-muted) group-hover:text-(--color-ink) sm-g-next">
        {t('common.read')}
      </div>
    </Link>
  );
}

function WritingRowBody({ writing }: { writing: WritingView }) {
  const t = useTranslations('writings.cards');
  const date = usePublished(writing.published_at);
  return (
    <div>
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2 flex items-baseline gap-3 flex-wrap">
        <span>{date}</span>
        <span className="text-(--color-faint)">·</span>
        <span>{t('readMinutesShort', { minutes: writing.read_minutes })}</span>
        <LockMark writing={writing} />
      </div>
      <h3 className="font-serif text-(--color-ink) group-hover:underline underline-offset-4 transition-colors text-title tracking-[-0.005em] font-normal">
        {writing.title}
      </h3>
      <p className="text-(--color-muted) mt-2 text-body">
        {writing.excerpt}
      </p>
    </div>
  );
}

// usePublished —— the publish day in the page's locale, in the reader's zone ('' when unpublished).
export function usePublished(iso?: string): string {
  return useStamp().day(iso ?? '');
}
