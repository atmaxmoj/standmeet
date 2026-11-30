// MastersStrip —— the top of /admin/drafts: the owner's résumé masters (named, persistent résumés;
// docs/design/resume-masters.md). A card shows the thumbnail, the name, the default badge, when it
// was updated and which draft it came from, and its actions: edit (the master editor), new draft
// from it, rename, make default, delete. "+ new master" starts a blank one. Paged through the one
// paginator (docs/design/paging.md).

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { HoldSkeleton, ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { DraftThumb } from '@/components/admin/sections/drafts/DraftThumb';
import { MasterNameModal } from '@/components/admin/sections/drafts/MasterModals';
import {
  createMaster, deleteMaster, mastersPage, renameMaster, setDefaultMaster, type MasterView,
} from '@/lib/admin/use-resume-masters';
import { useMastersTrash } from '@/lib/admin/use-trash';
import { usePaged } from '@/lib/state/create-paged-store';
import { useToast } from '@/lib/ui/toast';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePendingRun } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { usePending } from '@/lib/ui/use-pending';
import { useReportError } from '@/lib/ui/use-report-error';
import { useStamp } from '@/lib/ui/use-stamp';

// Dialog —— which modal is open: a new master or a rename (null = none). Delete opens none: it
// trashes at once and offers restore.
type Dialog = { kind: 'new' } | { kind: 'rename'; master: MasterView } | null;

export function MastersStrip({ onNewDraft }: { onNewDraft: (masterId: string) => void }) {
  const t = useTranslations('adminJobs.masters');
  const page = usePaged(mastersPage);
  const [dialog, setDialog] = useState<Dialog>(null);
  return (
    <section data-testid="masters-strip" className="gap-y-4 mb-6">
      <AdminSectionHead aside={<span data-testid="masters-total">{page.total ?? ''}</span>}>
        {t('heading')}
      </AdminSectionHead>
      <p className="lg:col-span-7 font-serif text-small text-(--color-muted)">{t('hint')}</p>
      {/* HoldSkeleton: the buttons and the drafts below wait for the list, never pushed or pulled. */}
      <ListPane status={page.status} count={page.items.length} empty={<MastersEmpty />} skeleton={<HoldSkeleton />}>
        <div className="col-span-full grid grid-cols-subgrid gap-y-6">
          {page.items.map((m) => (
            <MasterCard key={m.id} master={m} onNewDraft={onNewDraft} onDialog={setDialog} />
          ))}
        </div>
      </ListPane>
      <LoadMore page={page} testid="masters-load-more" />
      <NewMasterBtn onOpen={() => setDialog({ kind: 'new' })} />
      <StripDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}

function MastersEmpty() {
  const t = useTranslations('adminJobs.masters');
  return (
    <div className="sm-empty" data-testid="masters-empty">
      <p className="sm-empty-title">{t('emptyTitle')}</p>
      <p className="sm-empty-hint font-serif">{t('emptyHint')}</p>
    </div>
  );
}

function NewMasterBtn({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('adminJobs.masters');
  return (
    <div>
      <button type="button" onClick={onOpen} data-testid="master-new" className="sm-btn sm-btn-outline sm-btn-sm sm-hit">
        {t('new')}
      </button>
    </div>
  );
}

function MasterCard({ master, onNewDraft, onDialog }: {
  master: MasterView; onNewDraft: (id: string) => void; onDialog: (d: Dialog) => void;
}) {
  const t = useTranslations('adminJobs.masters');
  const router = useRouter();
  return (
    // Same placement as a draft: five tracks a card, three for the words, two for the page.
    <article data-row="master" data-testid="master-card"className="col-span-full lg:col-span-5 grid grid-cols-subgrid gap-y-4 border-t border-(--color-rule) hover:border-(--color-ink) transition-colors pt-4">
      <div className="col-span-full sm:col-span-4 lg:col-span-3 flex flex-col gap-2 min-w-0">
        <MasterCardHead master={master} />
        <MasterMeta master={master} />
        <div className="flex items-baseline gap-3 flex-wrap mt-2">
          <button type="button" data-testid="master-edit" aria-label={`${t('edit')}: ${master.name}`} onClick={() => router.push(`/admin/edit-master/${master.id}`)} className="sm-btn sm-btn-outline sm-btn-sm sm-hit">{t('edit')}</button>
          <button type="button" data-testid="master-new-draft" aria-label={`${t('newDraft')}: ${master.name}`} onClick={() => onNewDraft(master.id)} className="sm-btn sm-btn-solid sm-btn-sm sm-hit">{t('newDraft')}</button>
        </div>
        <MasterMinorActions master={master} onDialog={onDialog} />
      </div>
      <div className="col-span-full sm:col-span-2 min-w-0"><DraftThumb row={master} /></div>
    </article>
  );
}

function MasterCardHead({ master }: { master: MasterView }) {
  const t = useTranslations('adminJobs.drafts');
  return (
    <div className="flex items-baseline gap-2 flex-wrap">
      <h3 data-testid="master-name" className="font-serif text-lead text-(--color-ink) font-medium tracking-[-0.005em]">{master.name}</h3>
      {master.is_default && <span data-testid="master-default-badge" className="sm-pill is-accent">{t('defaultBadge')}</span>}
    </div>
  );
}

function MasterMeta({ master }: { master: MasterView }) {
  const t = useTranslations('adminJobs.masters');
  const date = useStamp().day(master.updated_at);
  return (
    <p data-testid="master-meta" className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
      {master.from_company === '' ? t('metaUpdated', { date }) : t('metaFrom', { date, company: master.from_company })}
    </p>
  );
}

const MINOR = 'sm-hit mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4 bg-transparent';
const MINOR_DANGER = 'sm-hit mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-accent) bg-transparent';

function MasterMinorActions({ master, onDialog }: { master: MasterView; onDialog: (d: Dialog) => void }) {
  const t = useTranslations('adminJobs.masters');
  const run = useAction();
  const trashNow = useTrashMaster(master);
  // The delete's own pending state: aria-busy + sm-pending while it runs; a second press is ignored.
  const pending = usePendingRun();
  const defaulting = usePending();
  // The card leaving moves focus to the next card's delete (focus-after-remove).
  const away = useFocusAfterRemove();
  const onDelete = () => pending.run(() => { away.arm(); return trashNow(); });
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <button type="button" data-testid="master-rename" aria-label={`${t('rename')}: ${master.name}`} className={MINOR} onClick={() => onDialog({ kind: 'rename', master })}>{t('rename')}</button>
      {/* Fixed actions first, the conditional one last: delete never moves when "set default" comes and goes. */}
      <button type="button" ref={away.ref} data-remove="" data-testid="master-delete" aria-label={`${t('delete')}: ${master.name}`} aria-busy={pending.busy} className={`sm-pending ${MINOR_DANGER}`} onClick={onDelete}>{t('delete')}</button>
      {!master.is_default && (
        <button type="button" data-testid="master-set-default" aria-label={`${t('setDefault')}: ${master.name}`} className={`sm-pending ${MINOR}`} {...defaulting.props(() => run(() => setDefaultMaster(master.id), { key: `master-default:${master.id}`, success: t('defaulted') }))}>
          {t('setDefault')}
        </button>
      )}
    </div>
  );
}

// useTrashMaster —— a master goes to the trash (kept 90 days), so delete acts at once and the toast
// offers "restore" — no question first (the question sat on top of a safety net).
function useTrashMaster(master: MasterView): () => Promise<void> {
  const t = useTranslations('adminJobs.masters');
  const trash = useMastersTrash();
  const toast = useToast();
  const report = useReportError();
  const run = useAction();
  const restore = () => void run(() => trash.restore(master.id), { success: t('restored', { name: master.name }) });
  return () => deleteMaster(master.id).then(
    () => toast.success(t('trashed', { name: master.name }), { label: t('restore'), onClick: restore }),
    report,
  );
}

// StripDialogs —— the one open modal, if any. Each closes itself on success.
function StripDialogs({ dialog, onClose }: { dialog: Dialog; onClose: () => void }) {
  const t = useTranslations('adminJobs.masters');
  const router = useRouter();
  // busy drives the modal submit's pending state (aria-busy + sm-pending) while the save runs.
  const [run, busy] = useActionState();
  const create = (name: string): void => {
    void run(async () => {
      const m = await createMaster(name);
      onClose();
      router.push(`/admin/edit-master/${m.id}`);
    }, { key: 'master-create', success: t('created') });
  };
  const map = {
    new: () => <MasterNameModal kind="new" initial="" onClose={onClose} onSubmit={create} busy={busy} />,
    rename: (m: MasterView) => (
      <MasterNameModal
        kind="rename" initial={m.name} onClose={onClose} busy={busy}
        onSubmit={(name) => void run(async () => { await renameMaster(m.id, name); onClose(); }, { key: `master-rename:${m.id}`, success: t('renamed') })}
      />
    ),
  };
  return dialog === null ? null : dialog.kind === 'new' ? map.new() : map[dialog.kind](dialog.master);
}
