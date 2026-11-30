// RawFilterBar — the filter chips at the top of the Raw section.

'use client';

import { useTranslations } from 'next-intl';

import type { RawFilter } from '@/lib/admin/use-raw';

// Two states an inbox item can be in: not sorted yet, or turned into a note. "Flagged private" is
// not shown: everything in the inbox is already only-you, so the flag changes nothing a visitor sees.
const ORDER: readonly RawFilter[] = [
  'unprocessed', 'promoted', 'all',
];

// FILTER_KEY — the message key per filter. The label is translated; the RawFilter value
// itself (used in state / testids) stays the stable English union.
const FILTER_KEY: Record<RawFilter, string> = {
  'all': 'all',
  'unprocessed': 'unprocessed',
  'flagged-private': 'flaggedPrivate',
  'promoted': 'promoted',
};

type Props = {
  filter: RawFilter;
  // counts —— each tab's server total; undefined until they arrive (the tab shows no number).
  counts: Record<RawFilter, number> | undefined;
  setFilter: (f: RawFilter) => void;
};

export function RawFilterBar({ filter, counts, setFilter }: Props) {
  return (
    // Each tab is one unbroken run (label, then its count), and the row wraps whole tabs, so a count
    // never sits beside the wrong label.
    <div className="flex flex-wrap gap-x-3">
      {ORDER.map((f) => (
        <FilterButton key={f} f={f} active={f === filter} count={counts?.[f]} setFilter={setFilter} />
      ))}
    </div>
  );
}

function FilterButton({
  f, active, count, setFilter,
}: { f: RawFilter; active: boolean; count: number | undefined; setFilter: (f: RawFilter) => void }) {
  const t = useTranslations('adminCorpus.filter');
  const cls = active
    ? 'text-(--color-ink) border-b border-(--color-accent)'
    : 'text-(--color-muted) hover:text-(--color-ink)';
  return (
    <button
      type="button"
      onClick={() => setFilter(f)}
      className={`sm-hit mono text-meta tracking-[0.12em] uppercase min-h-11 inline-flex items-center whitespace-nowrap transition-colors ${cls}`}
    >
      <span>
        {t(FILTER_KEY[f])}{' '}
        <span className="text-(--color-faint) tabular-nums">{count}</span>
      </span>
    </button>
  );
}
