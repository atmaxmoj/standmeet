// DataSection —— /admin/data. Manage the per-microsite data stores: each microsite has its own
// NoSQL namespace visitors can write into (a poll tally, a sign-up sheet). This is where the owner
// inspects what a page has collected and deletes documents or clears a store.
//
// The store's write gate + isolation live in the backend; this section is the management view.
// A microsite with no store yet simply shows as empty — reads tolerate a not-yet-provisioned
// schema (the first visitor write creates it).

'use client';

import { useState } from 'react';

import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { LoadMore } from '@/components/admin/LoadMore';
import { LoadRegion } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  pickMicrositesBodyState,
  useAllMicrosites,
  type MicrositeSummary,
} from '@/lib/admin/use-microsites';
import { totalLabel, type PagedState } from '@/lib/state/create-paged-store';
import { isPending, useMicrositeStore, type StoreDoc } from '@/lib/admin/use-microsite-store';
import { useAction } from '@/lib/ui/use-action';
import { useStamp } from '@/lib/ui/use-stamp';
import { ApproveButton, PendingMark, StoreRules } from '@/components/admin/sections/DataStoreRules';

export function DataSection() {
  const t = useTranslations('adminPages.data');
  const page = useAllMicrosites();
  // One root element: the shell makes it a subgrid of the window's columns 3–12.
  return (
    <div>
      <SectionHeader
        kicker={t('kicker')}
        slug="data"
        count={totalLabel(page.total, String)}
      />
      <Intro />
      <Body page={page} />
    </div>
  );
}

function Intro() {
  const t = useTranslations('adminPages.data');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('intro')}
    </p>
  );
}

function Body({ page }: { page: PagedState<MicrositeSummary> }) {
  // One LoadRegion at one position for loading and error: the failure is announced in place.
  const map = {
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={page.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <><StoreList rows={page.items} /><LoadMore page={page} testid="data-load-more" /></>,
  } as const;
  return map[pickMicrositesBodyState({ status: page.status, error: page.error, rows: page.items })];
}

function ErrorBlock({ message }: { message: string }) {
  return (
    <p className="mono text-meta text-(--color-accent) mt-8" data-testid="data-error">
      {message}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminPages.data');
  return (
    <p className="font-serif text-body italic text-(--color-muted) mt-8 lg:col-span-7" data-testid="data-empty">
      {t('empty')}
    </p>
  );
}

function StoreList({ rows }: { rows: readonly MicrositeSummary[] }) {
  return (
    <div data-testid="data-list" className="grid grid-cols-subgrid border-b border-(--color-rule)">
      {rows.map((p) => <StoreRow key={p.id} page={p} />)}
    </div>
  );
}

// StoreRow —— one microsite, collapsed to its title. Opening it fetches that page's store on
// demand (no store is loaded until asked — a page's docs aren't in the microsites list).
function StoreRow({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.data');
  const [open, setOpen] = useState(false);
  return (
    // A row per page, split by a hairline (no box: its padding would start the words off the line).
    // The title starts on the first column; the path ends on the last.
    <div className="col-span-full grid grid-cols-subgrid border-t border-(--color-rule)">
      <button
        type="button"
        data-testid={`data-open-${page.slug}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="sm-hit col-span-full grid grid-cols-subgrid gap-y-1 items-baseline py-3 text-left hover:bg-(--color-surface)/40"
      >
        <span className="col-span-full lg:col-span-6 font-serif text-body text-(--color-ink)"><span className="sm-g-more">{page.title}</span></span>
        <span className="col-span-full lg:col-span-4 lg:justify-self-end mono text-meta text-(--color-faint)">{t('slugPath', { slug: page.slug })}</span>
      </button>
      {open ? <StoreView slug={page.slug} /> : null}
    </div>
  );
}

function StoreView({ slug }: { slug: string }) {
  const store = useMicrositeStore(slug);
  const map = {
    loading: <LoadRegion><Loading /></LoadRegion>,
    error: <LoadRegion><StoreError /></LoadRegion>,
    empty: <StoreEmpty />,
    list: <DocList slug={slug} store={store} />,
  } as const;
  return (
    <div className="col-span-full grid grid-cols-subgrid border-t border-(--color-rule)/60 py-3" data-testid={`data-store-${slug}`}>
      <StoreRules slug={slug} store={store} />
      <div className="col-span-full">{map[pickStoreState(store)]}</div>
    </div>
  );
}

type Store = ReturnType<typeof useMicrositeStore>;

// NOT_READY maps a non-ready status to a body state; 'ready' is handled separately (by count).
const NOT_READY = { idle: 'loading', loading: 'loading', error: 'error' } as const;

function pickStoreState(store: Store): 'loading' | 'error' | 'empty' | 'list' {
  return store.status === 'ready'
    ? (store.docs.length === 0 ? 'empty' : 'list')
    : NOT_READY[store.status];
}

function Loading() {
  return <ListSkeleton count={2} />;
}

function StoreError() {
  const t = useTranslations('adminPages.data');
  return <p className="mono text-meta text-(--color-accent)">{t('storeError')}</p>;
}

function StoreEmpty() {
  const t = useTranslations('adminPages.data');
  return <p className="font-serif text-body italic text-(--color-muted)">{t('storeEmpty')}</p>;
}

function DocList({ slug, store }: { slug: string; store: Store }) {
  return (
    <div className="flex flex-col">
      <ClearButton slug={slug} store={store} />
      {store.docs.map((d) => <DocRow key={d.id} doc={d} store={store} />)}
      <LoadMore page={store.page} testid={`data-docs-load-more-${slug}`} />
    </div>
  );
}

function ClearButton({ slug, store }: { slug: string; store: Store }) {
  const t = useTranslations('adminPages.data');
  const run = useAction();
  // Clearing wipes every document the page collected, with no trash → it asks in place first.
  return (
    <div className="flex justify-end">
      <ConfirmDelete
        label={t('clear')} name={t('slugPath', { slug })} testId={`data-clear-${slug}`}
        onConfirm={() => run(() => store.clear().then(store.reload), { success: t('cleared') })}
      />
    </div>
  );
}

function DocRow({ doc, store }: { doc: StoreDoc; store: Store }) {
  return (
    <div
      data-row="data-doc"data-testid={`data-doc-${doc.id}`}
      className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-x-6 gap-y-2 border-t border-(--color-rule)/60 py-2 mt-2"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
            {doc.collection}
          </span>
          {isPending(doc) ? <PendingMark /> : null}
          {/* Approve sits with the tag it answers; the row's right end holds delete alone, so it
              ends on the last column line. */}
          {isPending(doc) ? <ApproveButton doc={doc} store={store} /> : null}
        </div>
        <DocFields doc={doc.doc} />
        <DocFrom doc={doc.doc} />
      </div>
      {/* On a phone delete sits under the document, so it never squeezes it. */}
      <DeleteDocButton doc={doc} store={store} />
    </div>
  );
}

// A document is the page's own JSON plus the keys the host stamps on it (`_author`, `_created_at`,
// `_status`). The page's keys show as name/value pairs; the host's keys become one "from … · date"
// line. Anything that is not an object shows no fields.
const DocBodySchema = z.record(z.string(), z.unknown()).catch({});
const DocMetaSchema = z.object({
  _author: z.object({ name: z.string().catch(''), kind: z.string().catch('') }).catch({ name: '', kind: '' }),
  _created_at: z.string().catch(''),
}).catch({ _author: { name: '', kind: '' }, _created_at: '' });

// authorOf —— the writer's name; a write with no name says who kind of writer it was (agent, owner).
function authorOf(a: { name: string; kind: string }): string {
  return a.name || a.kind;
}

function valueText(v: unknown): string {
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function DocFields({ doc }: { doc: unknown }) {
  const fields = Object.entries(DocBodySchema.parse(doc)).filter(([k]) => !k.startsWith('_'));
  return (
    <dl className="mt-1 flex flex-col gap-1">
      {fields.map(([k, v]) => (
        <div key={k} className="flex flex-wrap items-baseline gap-x-3">
          <dt className="mono text-meta text-(--color-faint)">{k}</dt>
          <dd className="m-0 font-serif text-small text-(--color-ink) break-words">{valueText(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function DocFrom({ doc }: { doc: unknown }) {
  const t = useTranslations('adminPages.data');
  const stamp = useStamp();
  const meta = DocMetaSchema.parse(doc);
  const author = authorOf(meta._author);
  return (author || meta._created_at) && (
    <p className="mono text-meta text-(--color-muted) mt-1">
      {t('docFrom', { author, date: stamp.day(meta._created_at) })}
    </p>
  );
}

function DeleteDocButton({ doc, store }: { doc: StoreDoc; store: Store }) {
  const t = useTranslations('adminPages.data');
  const run = useAction();
  return (
    <ConfirmDelete
      label={t('delete')} name={`${doc.collection} ${doc.id}`} testId={`data-doc-delete-${doc.id}`}
      onConfirm={() =>
        run(() => store.deleteDoc(doc.collection, doc.id).then(store.reload), {
          success: t('docDeleted'),
        })
      }
      className="shrink-0 self-start"
    />
  );
}
