// DraftsSection —— /admin/drafts. On top, the owner's résumé masters (named, persistent; drafts
// start from one — docs/design/resume-masters.md). Below, the drafts: one per job, 24 h, each with
// the master it came from and how long it has left; a card's "open composer →" goes to the editor.
//
// Design source: docs/design/project/admin.js DraftsSection + DraftCard, and the masters mockups.
//
// Both lists page through the one paginator (docs/design/paging.md). The stores are module
// singletons, so the section re-reads both on mount: the composer (save, SEND, set as master) and
// the master editor change them while this page is not mounted.

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { create } from 'zustand';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { JobsFlow } from '@/components/admin/sections/jobs/JobsFlow';
import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { NewDraftModal } from '@/components/admin/modals/NewDraftModal';
import { DraftThumb } from '@/components/admin/sections/drafts/DraftThumb';
import { MastersStrip } from '@/components/admin/sections/drafts/MastersStrip';
import { adminAPI } from '@/lib/api/admin';
import { resolveBtnClass } from '@/lib/admin/btn-styles';
import { previewURL } from '@/lib/admin/save-draft';
import { useAction } from '@/lib/ui/use-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useToast } from '@/lib/ui/toast';
import { useStamp } from '@/lib/ui/use-stamp';
import { mastersPage } from '@/lib/admin/use-resume-masters';
import { totalLabel, usePaged } from '@/lib/state/create-paged-store';
import {
  draftActionKind,
  draftPillTone,
  draftsPage,
  hoursLeft,
  type AdminDraftRow,
} from '@/lib/admin/use-admin-drafts';

// Creating —— the new-draft modal is open, pre-selecting a master ('' = the default).
type Creating = { preselect: string } | null;

export function DraftsSection() {
  const t = useTranslations('adminJobs');
  const page = usePaged(draftsPage);
  const [creating, setCreating] = useState<Creating>(null);
  const discard = useDeferredDiscard();
  const router = useRouter();
  useEffect(() => { void draftsPage.getState().reload(); void mastersPage.getState().reload(); }, []);
  // Open composer → the full-page Puck editor route. Editing / Save / SEND (commit) all live there
  // now (PuckComposer); this section is just the list + the way in.
  const openComposer = (id: string): void => { router.push(`/admin/edit-resume/${id}`); };
  const rows = page.items.filter((r) => !discard.hidden.has(r.id));
  const total = liveTotal(page.total, page.items, discard.hidden);
  return (
    <>
      <SectionHeader
        kicker={t('drafts.kicker')}
        slug="drafts"
        count={totalLabel(total, (count) => t('drafts.titlePending', { count }))}
        action={<NewDraftBtn onOpen={() => setCreating({ preselect: '' })} />}
      />
      <DraftsNext some={(total ?? rows.length) > 0} />
      <Intro />
      <MastersStrip onNewDraft={(preselect) => setCreating({ preselect })} />
      <DraftsHeading total={total} />
      <ListPane status={page.status} count={rows.length} empty={<EmptyState />}>
        <DraftList rows={rows} onOpen={openComposer} onDiscard={discard.start} />
      </ListPane>
      <LoadMore page={page} testid="drafts-load-more" />
      {creating && (
        <NewDraftModal
          preselect={creating.preselect}
          onClose={() => setCreating(null)}
          onCreated={() => { setCreating(null); void draftsPage.getState().reload(); }}
        />
      )}
    </>
  );
}

// DISCARD_DELAY_MS —— how long the RESTORE toast stays (lib/ui/toast ACTION_TTL_MS). The DELETE waits
// as long, and longer while the owner is on the toaster (pointer over it, or focus inside it).
const DISCARD_DELAY_MS = 10_000;

function toasterInUse(): boolean {
  const region = document.querySelector('[data-testid="toaster"]');
  return region !== null && (region.contains(document.activeElement) || region.matches(':hover'));
}

// Pending discards live at module scope, like the toaster (app/layout.tsx), so a discard outlives
// this page: RESTORE works from any page until the timer ends, and the DELETE waits for that timer.
const pendingDiscards = create<{ hidden: ReadonlySet<string> }>(() => ({ hidden: new Set() }));
const discardTimers = new Map<string, ReturnType<typeof setTimeout>>();

function hideDraft(id: string) {
  pendingDiscards.setState(({ hidden }) => ({ hidden: new Set([...hidden, id]) }));
}

function unhideDraft(id: string) {
  pendingDiscards.setState(({ hidden }) => ({ hidden: new Set([...hidden].filter((x) => x !== id)) }));
}

function scheduleDiscard(id: string, commit: (id: string) => void) {
  const tick = () => (toasterInUse() ? scheduleDiscard(id, commit) : commit(id));
  discardTimers.set(id, setTimeout(tick, DISCARD_DELAY_MS));
}

function restoreDiscard(id: string) {
  clearTimeout(discardTimers.get(id));
  discardTimers.delete(id);
  unhideDraft(id);
}

// liveTotal —— the server total minus the drafts on this page that wait for their DELETE.
function liveTotal(total: number | null, rows: readonly AdminDraftRow[], hidden: ReadonlySet<string>): number | null {
  return total === null ? null : total - rows.filter((r) => hidden.has(r.id)).length;
}

// useDeferredDiscard —— discard works like deleting a master: the card leaves at once and a toast
// offers RESTORE; no question first. There is no draft trash on the server, so the DELETE
// (/drafts/{id}, the same idempotent usecase as MCP resume.discard_draft) is sent only when the
// toast's time runs out without a restore, on this page or any other.
// ponytail: the timer mirrors the toast's TTL; an onExpire hook on ToastAction would tie them exactly.
function useDeferredDiscard() {
  const t = useTranslations('adminJobs');
  const toast = useToast();
  const run = useAction();
  const hidden = pendingDiscards((s) => s.hidden);
  const commit = (id: string) => {
    discardTimers.delete(id);
    void run(async () => {
      await adminAPI.deleteVoid(`/drafts/${id}`);
      await draftsPage.getState().reload();
    }, { key: `draft-discard-${id}` }).finally(() => unhideDraft(id));
  };
  const start = (id: string) => {
    hideDraft(id);
    scheduleDiscard(id, commit);
    toast.success(t('drafts.discarded'), { label: t('masters.restore'), onClick: () => restoreDiscard(id) });
  };
  return { hidden, start };
}

// DraftsHeading —— the drafts list gets a heading of its own, so a draft card is never read as a
// master card above it.
function DraftsHeading({ total }: { total: number | null }) {
  const t = useTranslations('adminJobs');
  return <AdminSectionHead className="mb-4" aside={<span>{total ?? ''}</span>}>{t('drafts.listHeading')}</AdminSectionHead>;
}

// DraftsNext —— step 3. The control for both states is on this screen (new draft at the top, open
// on each card), so the line carries no link.
const DRAFTS_NEXT: Record<string, string> = { false: 'draftsNone', true: 'draftsSome' };

function DraftsNext({ some }: { some: boolean }) {
  const t = useTranslations('adminJobs.flow');
  return <JobsFlow step="drafts" next={{ text: t(DRAFTS_NEXT[String(some)]!) }} />;
}

function NewDraftBtn({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('adminJobs');
  return <button type="button" onClick={onOpen} data-testid="drafts-new" className={`sm-hit ${resolveBtnClass('solid')}`}>{t('drafts.new')}</button>;
}

// ink —— the <ink> tag for t.rich: lifts an emphasized word mid-sentence to ink color.
const ink = (chunks: React.ReactNode) => (
  <span className="text-(--color-ink)">{chunks}</span>
);

function Intro() {
  const t = useTranslations('adminJobs');
  return (
    <p className="block lg:col-span-7 font-serif text-body text-(--color-muted) mb-6">
      {t.rich('drafts.intro', { ink })}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-empty" data-testid="drafts-empty">
      <p className="sm-empty-title">{t('drafts.emptyTitle')}</p>
      <p className="sm-empty-hint font-serif">
        {t.rich('drafts.emptyHint', {
          code: (chunks) => <code className="mono">{chunks}</code>,
        })}
      </p>
    </div>
  );
}

function DraftList({
  rows, onOpen, onDiscard,
}: {
  rows: readonly AdminDraftRow[];
  onOpen: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-6">
      {rows.map((r) => <DraftCard key={r.id} row={r} onOpen={() => onOpen(r.id)} onDiscard={() => onDiscard(r.id)} />)}
    </div>
  );
}

// Two drafts side by side, five tracks each (window columns 3–7 and 8–12). Inside one: the words
// take three tracks, the page thumbnail two. A hairline above, no box: a box's padding would start
// the words off the column line.
function DraftCard({
  row, onOpen, onDiscard,
}: { row: AdminDraftRow; onOpen: () => void; onDiscard: () => void }) {
  return (
    <article data-row="draft" data-testid="draft-card"data-draft-id={row.id} className="col-span-full lg:col-span-5 grid grid-cols-subgrid gap-y-4 border-t border-(--color-rule) hover:border-(--color-ink) transition-colors pt-4">
      <div className="col-span-full sm:col-span-4 lg:col-span-3 min-w-0 flex flex-col gap-3">
        <DraftCardHead company={row.company} role={row.role} status={row.status} />
        <DraftCardMeta row={row} />
        <DraftDiff text={row.diff_text} />
        <DraftCardActions onOpen={onOpen} onDiscard={onDiscard} draftId={row.id} name={`${row.company} · ${row.role}`} actionKind={draftActionKind(row.status)} />
      </div>
      <div className="col-span-full sm:col-span-2 min-w-0"><DraftThumb row={row} /></div>
    </article>
  );
}

function DraftCardHead({ company, role, status }: { company: string; role: string; status?: AdminDraftRow['status'] }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div>
        <h3 className="font-serif text-lead text-(--color-ink) font-medium tracking-[-0.005em]">
          {company}
        </h3>
        <p className="font-serif italic text-small text-(--color-muted)">
          {role}
        </p>
      </div>
      <DraftStatusPill status={status} />
    </div>
  );
}

function DraftStatusPill({ status }: { status?: AdminDraftRow['status'] }) {
  const label = status ?? 'draft';
  return (
    <span data-testid="draft-status-pill" className={`sm-pill ${draftPillTone(status)}`}>
      <span className="sm-dot-mark" />
      {label}
    </span>
  );
}

// DraftCardMeta —— updated · job · based on <master> · N hours left.
function DraftCardMeta({ row }: { row: AdminDraftRow }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) flex items-baseline gap-x-3 gap-y-1 flex-wrap">
      <span>{t('drafts.metaUpdated', { date: stamp.day(row.updated_at) })}</span>
      <span className="text-(--color-faint)">·</span>
      <span>{t.rich('drafts.metaJob', { job: row.for_job, ink })}</span>
      {row.based_on_master_name !== '' && (
        <span data-testid="draft-based-on">{t('drafts.basedOn', { name: row.based_on_master_name })}</span>
      )}
      <span data-testid="draft-expiry" className="sm-pill">
        {t('drafts.hoursLeft', { count: hoursLeft(row.expires_at, Date.now()) })}
      </span>
    </div>
  );
}

function DraftDiff({ text }: { text?: string }) {
  return text ? (
    // The accent bar hangs in the gutter, so the quoted words stay on the column line.
    <blockquote className="relative m-0 mono text-meta text-(--color-muted) before:absolute before:-left-3 before:inset-y-0 before:w-0.5 before:bg-(--color-ink)">
      {text}
    </blockquote>
  ) : null;
}

type CardActionProps = { onOpen: () => void; onDiscard: () => void; draftId: string; name: string };

function DraftCardActions({ actionKind, ...p }: CardActionProps & { actionKind: 'reviewing' | 'draft' | 'sent' }) {
  const map = {
    reviewing: <ReviewingActions {...p} />,
    draft: <DraftActions {...p} />,
    sent: <SentActions {...p} />,
  } as const;
  return map[actionKind];
}

function ReviewingActions({ onOpen, draftId, name }: Omit<CardActionProps, 'onDiscard'>) {
  const t = useTranslations('adminJobs');
  return (
    <div className="flex items-baseline gap-3">
      <button
        type="button" onClick={onOpen} aria-label={`${t('drafts.openComposer')}: ${name}`}
        className="sm-btn sm-btn-outline sm-btn-sm sm-hit"
        data-testid={`draft-open-${draftId}`}
      >
        {/* The glyph sits on the words: on the flex sm-btn it took the gap plus its own space. */}
        <span className="sm-g-next">{t('drafts.openComposer')}</span>
      </button>
      {/* "edit" and "regenerate" are gone: the composer is the editor, and there is no regenerate
          call. A button with nothing behind it is a lie, not a disabled feature. */}
    </div>
  );
}

function DraftActions({ onOpen, onDiscard, draftId, name }: CardActionProps) {
  const t = useTranslations('adminJobs');
  // The card leaving moves focus to the next card's discard (focus-after-remove).
  const away = useFocusAfterRemove();
  return (
    <div className="flex flex-wrap items-baseline gap-3" data-testid={`draft-actions-${draftId}`}>
      <button
        type="button" onClick={onOpen} aria-label={`${t('drafts.openComposer')}: ${name}`}
        className="sm-btn sm-btn-outline sm-btn-sm sm-hit"
        data-testid={`draft-open-${draftId}`}
      >
        <span className="sm-g-next">{t('drafts.openComposer')}</span>
      </button>
      <button
        type="button" ref={away.ref} data-remove="" onClick={() => { away.arm(); onDiscard(); }} aria-label={`${t('drafts.discard')}: ${name}`}
        className="sm-hit mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-accent)"
        data-testid={`draft-discard-${draftId}`}
      >
        {t('drafts.discard')}
      </button>
    </div>
  );
}

// SentActions —— a sent draft's two ways on: the applications list (a draft row carries no
// application id, so the list, not one application) and the draft's rendered PDF. The PDF is a
// backend route, so a plain <a>, not next/link.
function SentActions({ draftId, name }: Pick<CardActionProps, 'draftId' | 'name'>) {
  const t = useTranslations('adminJobs');
  return (
    <div className="flex flex-wrap items-baseline gap-3" data-testid={`draft-sent-${draftId}`}>
      <Link href="/admin/applications" className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4">
        {t('drafts.viewApplication')}
      </Link>
      <a href={previewURL(draftId, 0)} target="_blank" rel="noreferrer" aria-label={`${t('drafts.viewPdf')}: ${name}`} className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4">
        <span className="sm-g-out">{t('drafts.viewPdf')}</span>
      </a>
    </div>
  );
}
