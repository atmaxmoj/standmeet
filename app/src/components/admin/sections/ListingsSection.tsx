// ListingsSection —— /admin/listings. Jobs fetched from sources, currently living in a
// Redis 1d-TTL pool. Design source: admin.js ListingsSection (1348-1406).
//
// Two changes the owner asked for, touring the live instance:
//   · **Auto-fetch, not "go ask Claude"** — the section pulls new jobs itself (once per
//     session on open, plus a manual button); the wiring is in use-admin-listings.
//   · **Virtual list** — the pool can hold a thousand-plus rows; render only what's on
//     screen (@tanstack/react-virtual) so a big pool doesn't paint a thousand DOM nodes.

'use client';

import { useRef, useState } from 'react';

import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslations } from 'next-intl';

import { ListingsHistory } from '@/components/admin/ListingsHistory';
import { LoadRegion } from '@/components/admin/ListPane';
import { usePending } from '@/lib/ui/use-pending';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { JobsFlow, type Next } from '@/components/admin/sections/jobs/JobsFlow';
import { Chip } from '@/components/admin/atoms/Chip';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  useAdminListings, pickListingsBodyState, type AdminListingRow,
} from '@/lib/admin/use-admin-listings';

const ROW_PX = 64;

type ListingsView = 'pool' | 'history';

export function ListingsSection() {
  const t = useTranslations('adminJobs');
  const hook = useAdminListings();
  const [view, setView] = useState<ListingsView>('pool');
  return (
    <>
      <SectionHeader
        kicker={t('listings.kicker')}
        slug="listings"
        count={hook.loading ? '' : t('listings.titleInPool', { count: hook.rows.length })}
      />
      <ListingsNext some={hook.rows.length > 0} />
      <Intro />
      <ViewChips view={view} onChange={setView} />
      {view === 'pool' ? (
        <>
          <FetchBar fetching={hook.fetching} pending={hook.pendingSources} onFetch={hook.fetchNow} />
          <Body rows={hook.rows} loading={hook.loading} error={hook.error} />
        </>
      ) : <ListingsHistory />}
    </>
  );
}

// ListingsNext —— step 2: with no jobs the one thing is "fetch now" (right below); with jobs, pick
// one and start its draft.
const LISTINGS_NEXT: Record<string, Next> = {
  false: { text: 'listingsNone' },
  true: { text: 'listingsSome', href: '/admin/drafts', cta: 'listingsCta' },
};

function ListingsNext({ some }: { some: boolean }) {
  const t = useTranslations('adminJobs.flow');
  const n = LISTINGS_NEXT[String(some)]!;
  return <JobsFlow step="listings" next={{ text: t(n.text), href: n.href, cta: n.cta && t(n.cta) }} />;
}

// ViewChips —— today's pool, or everything seen (the ledger, roadmap 8.3.b).
function ViewChips({ view, onChange }: { view: ListingsView; onChange: (v: ListingsView) => void }) {
  const t = useTranslations('adminJobs');
  return (
    // A subgrid row (the section root rule makes this div one): each chip sits in its own cell, so
    // both chips start on a column line.
    <div className="gap-y-2 mb-4">
      <span className="col-span-3 lg:col-span-2 justify-self-start">
        <Chip active={view === 'pool'} onClick={() => onChange('pool')} testid="listings-view-pool">
          {t('listings.viewPool')}
        </Chip>
      </span>
      <span className="col-span-3 justify-self-start">
        <Chip active={view === 'history'} onClick={() => onChange('history')} testid="listings-view-history">
          {t('listings.viewHistory')}
        </Chip>
      </span>
    </div>
  );
}

// FetchBar —— the manual "fetch now" control. Auto-fetch already runs on the first open
// this session; this is for pulling again on demand, and it's what replaces the old
// "ask Claude to run jobs.fetch_new" instruction. `pending` —— sources the server's receipt says
// are still fetching in the background (the list refreshes itself once they are done).
function FetchBar({ fetching, pending, onFetch }: {
  fetching: boolean; pending: number; onFetch: () => Promise<void>;
}) {
  const t = useTranslations('adminJobs');
  // Busy, not disabled: a press while it fetches is ignored. The words stay "fetch now"; aria-busy and
  // sm-pending's aria-hidden "…" show it is running.
  const press = usePending(fetching);
  return (
    <div className="flex items-baseline gap-3 mb-4">
      <button
        type="button" {...press.props(onFetch)}
        data-testid="listings-fetch"
        className="sm-pending sm-btn sm-btn-outline sm-btn-sm sm-hit"
      >
        {t('listings.fetchNow')}
      </button>
      {pending > 0 && (
        <span className="mono text-meta text-(--color-muted)" data-testid="listings-fetch-pending">
          {t('listings.pendingSources', { count: pending })}
        </span>
      )}
    </div>
  );
}

function Body({
  rows, loading, error,
}: { rows: readonly AdminListingRow[]; loading: boolean; error: string | null }) {
  // loading and error share one LoadRegion at one position: React keeps the role="status" node, so
  // the error is announced when it replaces the skeleton.
  const map = {
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <ListingTable rows={rows} />,
  } as const;
  return map[pickListingsBodyState(rows.length, loading, error)];
}

function ErrorBlock({ message }: { message: string }) {
  return (
    <p className="block mono text-meta text-(--color-accent)" data-testid="listings-error">
      {message}
    </p>
  );
}

// ListingTable —— the virtualized pool. Only the rows in view (plus a small overscan)
// are in the DOM; a scroll offset picks which. estimateSize is fixed because each row is
// clamped to one line (truncated title), so no row is taller than ROW_PX.
function ListingTable({ rows }: { rows: readonly AdminListingRow[] }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_PX,
    overscan: 10,
  });
  return (
    <div ref={parentRef} data-testid="listings-list" className="block max-h-150 overflow-auto">
      {/* eslint-disable-next-line no-restricted-syntax -- virtualizer needs the runtime total height */}
      <div style={{ height: `${virt.getTotalSize()}px`, position: 'relative' }}>
        {virt.getVirtualItems().map((vi) => (
          <VirtualRow key={rows[vi.index]!.cache_id} job={rows[vi.index]!} start={vi.start} />
        ))}
      </div>
    </div>
  );
}

function VirtualRow({ job, start }: { job: AdminListingRow; start: number }) {
  return (
    // eslint-disable-next-line no-restricted-syntax -- virtualizer positions each row at a runtime offset
    <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${start}px)` }}>
      <ListingRow job={job} />
    </div>
  );
}

function ListingRow({ job }: { job: AdminListingRow }) {
  return (
    // A virtual row is absolutely placed, so it cannot be a subgrid. It is as wide as the content
    // (window columns 3–12), so ten equal tracks with the page gutter land on the same lines:
    // title 3–7, company 8–9, source · place 10–12. Below lg it is one truncated line, edge to edge.
    <li className="list-none" data-testid={`listing-row-${job.cache_id}`}>
      <a
        href={job.url || undefined}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`listing-link-${job.cache_id}`}
        className="sm-hit h-16 flex flex-col justify-center lg:grid lg:grid-cols-10 lg:gap-x-6 lg:items-center border-t border-(--color-rule) no-underline text-inherit hover:border-(--color-ink) transition-colors"
      >
        {/* The row opens the posting in a new tab: sm-g-out's ↗ follows the title, outside its
            truncation so a long title never clips it. */}
        <span className="min-w-0 flex lg:col-span-5 font-serif text-body text-(--color-ink) sm-g-out">
          <span className="min-w-0 truncate">{job.title}</span>
        </span>
        <span className="min-w-0 truncate lg:col-span-2 mono text-meta tracking-[0.12em] uppercase text-(--color-muted)">
          {job.company}
        </span>
        <span className="min-w-0 truncate lg:col-span-3 mono text-meta text-(--color-faint)">
          {fmtMeta(job)}
        </span>
      </a>
    </li>
  );
}

function fmtMeta(job: AdminListingRow): string {
  const where = job.location ? ` · ${job.location}` : '';
  return `${job.source_kind}${where}`;
}

// mono —— the <mono> tag for t.rich: renders an MCP tool name as monospace ink.
const mono = (chunks: React.ReactNode) => (
  <span className="mono text-(--color-ink)">{chunks}</span>
);

function Intro() {
  const t = useTranslations('adminJobs');
  return (
    <p className="block lg:col-span-7 font-serif text-body text-(--color-muted) mb-4">
      {t.rich('listings.intro', { mono })}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-empty">
      <div className="sm-smallcaps mb-2">{t('listings.emptyKicker')}</div>
      <div className="sm-empty-title">{t('listings.emptyTitle')}</div>
      <p className="sm-empty-hint font-serif">
        {t.rich('listings.emptyHint', { mono })}
      </p>
    </div>
  );
}
