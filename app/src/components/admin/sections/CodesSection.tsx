// CodesSection —— the design-spec version of /admin/codes.
// SectionHeader + intro copy + a grid of CodeCard. "+ new code" opens CodeCreateModal.
// Modal save calls useCodes.createCode; the QR / Preview modals are wired in too.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { DangerConfirm } from '@/components/admin/sections/corpus/DangerConfirm';
import { CodeTable } from '@/components/admin/sections/codes/CodeTable';
import { NoCodeDoor } from '@/components/admin/sections/codes/NoCodeDoor';
import { CodeCreateModal } from '@/components/admin/modals/CodeCreateModal';
import { CodeQRModal } from '@/components/admin/modals/CodeQRModal';
import { VisitorPreviewModal } from '@/components/admin/modals/VisitorPreviewModal';
import { ListPane } from '@/components/admin/ListPane';
import { Chip } from '@/components/admin/atoms/Chip';
import { LoadMore } from '@/components/admin/LoadMore';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { useCodeModalState } from '@/lib/admin/use-code-modals';
import { groupMessageKey, groupOf } from '@/lib/admin/nav';
import { useCodes, type CodeView, type CodesHook } from '@/lib/admin/use-codes';
import { CODE_FILTERS, asCodeFilter } from '@/lib/admin/code-filter';
import { useAction } from '@/lib/ui/use-action';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function CodesSection() {
  const t = useTranslations('adminAccess');
  // The kicker is the sidebar group's own name (one source: adminNav.group.*).
  const nav = useTranslations('adminNav');
  const hook = useCodes();
  const modals = useCodeModalState();
  const run = useAction();
  useEffectErrorToast(hook.error);
  // A revoke cannot be undone, so it asks first (RevokeConfirm). Then a toast on both success and
  // failure (no silent failure: if the revoke didn't take effect, the owner must know).
  const [revoking, setRevoking] = useState<CodeView | null>(null);
  const revokeWithToast = useCallback(
    // Keyed per code: the default key is the function's source, the same for every row, so a
    // second revoke while the first was in flight was dropped silently.
    (id: string) => run(() => hook.revokeCode(id), { key: `revoke:${id}`, success: t('codes.toast.revoked') }),
    [hook, run, t],
  );
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid, and a bare
    // paragraph turned into a grid would squeeze its words into one column.
    <div>
      <SectionHeader
        kicker={nav(groupMessageKey(groupOf('codes').id))}
        slug="codes"
        count={titleCount(hook, t)}
        action={<NewCodeBtn open={modals.openCreate} />}
      />
      {/* Two doors, in the order a newcomer meets them: the open one, then the coded one. */}
      <NoCodeDoor />
      <WithCodeHead />
      <CodeFilterRow hook={hook} />
      <CodeListBody
        hook={hook}
        openCreate={modals.openCreate}
        openQR={modals.openQR}
        openPreview={modals.openPreview}
        revokeCode={setRevoking}
      />
      <RevokeConfirm code={revoking} onCancel={() => setRevoking(null)} revoke={revokeWithToast} />
      <CodeCreateModalSlot
        open={modals.creating}
        editing={modals.editing}
        onClose={modals.closeAll}
        createCode={hook.createCode}
        updateQuotas={hook.updateQuotas}
      />
      <ModalSlot code={modals.qrCode} kind="qr" onClose={modals.closeAll} />
      <ModalSlot code={modals.previewCode} kind="preview" onClose={modals.closeAll} />
    </div>
  );
}

function NewCodeBtn({ open }: { open: () => void }) {
  const t = useTranslations('adminAccess');
  // Btn's onClick passes a MouseEvent; openCreate(existing?) must not receive that
  // event as `existing` (it would make the modal think this is an edit). Wrap it in
  // a bare call. It sits in the header like every other section's create (and so goes to the phone
  // bottom bar).
  return (
    <button type="button" onClick={() => open()} className={HEADER_ACTION_CLS}>
      {t('codes.new')}
    </button>
  );
}

type Translator = ReturnType<typeof useTranslations>;

// The count uses the state name "working" (stored as active).
function titleCount(hook: CodesHook, t: Translator): string {
  return hook.counts ? t('codeUi.count', { active: hook.counts.active, all: hook.counts.all }) : '';
}

// The chips use the code-state names from the design brief (working · turned off · ended), not the
// stored status words: each filter reads as codeUi.state.<name>.
const FILTER_NAME: Record<string, string> = { active: 'working', revoked: 'off', expired: 'ended', all: 'all' };

// CodeFilterRow —— status chips (each with its server-side count) + a search over code and
// label. Both are page params: changing one reloads from page 1 on the server.
function CodeFilterRow({ hook }: { hook: CodesHook }) {
  const t = useTranslations('adminAccess');
  const { params, setParams } = hook.page;
  const current = asCodeFilter(params.state);
  return (
    // Columns: the chips 3–9, the search 10–12.
    <div className="col-span-full grid grid-cols-subgrid gap-y-3 items-center mb-6" data-testid="codes-filters">
      <div className="col-span-full lg:col-span-7 flex items-center gap-2 flex-wrap">
        {CODE_FILTERS.map((f) => (
          <Chip key={f} active={current === f} onClick={() => setParams({ state: f })} testid={`codes-filter-${f}`}>
            {t(`codeUi.state.${FILTER_NAME[f]!}`)} {hook.counts?.[f] ?? ''}
          </Chip>
        ))}
      </div>
      <div className="col-span-full lg:col-span-3">
        <PickerSearchField
          value={params.q ?? ''} onChange={(q) => setParams({ q })}
          placeholder={t('codes.searchPlaceholder')} testid="codes-search"
        />
      </div>
    </div>
  );
}

// WithCodeHead —— the second door's name and what a code does in one sentence. The control that makes
// a code is the section header's action. Columns: the words 3–9.
function WithCodeHead() {
  const t = useTranslations('adminAccess.codeUi');
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-3 border-t border-(--color-ink) pt-6 mb-4">
      <div className="col-span-full lg:col-span-7 flex flex-col gap-2">
        <h2 className="m-0 mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('withCodeTitle')}</h2>
        <p className="m-0 font-serif text-body text-(--color-muted)">{t('withCodeBody')}</p>
      </div>
    </div>
  );
}

function CodeListBody({
  hook, openCreate, openQR, openPreview, revokeCode,
}: {
  hook: CodesHook;
  openCreate: (existing?: CodeView) => void;
  openQR: (c: CodeView) => void;
  openPreview: (c: CodeView) => void;
  revokeCode: (c: CodeView) => void;
}) {
  // Outer pane: no codes at all (the server's count). Inner pane: codes exist, none in this
  // filter / search.
  return (
    <ListPane status={hook.status} count={hook.counts?.all ?? hook.codes.length} empty={<EmptyState />}>
      <ListPane status={hook.status} count={hook.codes.length} empty={<FilteredEmpty q={hook.page.params.q} />}>
        <CodeGrid
          codes={hook.codes}
          openEdit={openCreate}
          openQR={openQR}
          openPreview={openPreview}
          revokeCode={revokeCode}
        />
        <LoadMore page={hook.page} testid="codes-load-more" />
      </ListPane>
    </ListPane>
  );
}

function CodeGrid({
  codes, openEdit, openQR, openPreview, revokeCode,
}: {
  codes: readonly CodeView[];
  openEdit: (existing?: CodeView) => void;
  openQR: (c: CodeView) => void;
  openPreview: (c: CodeView) => void;
  revokeCode: (c: CodeView) => void;
}) {
  return (
    <CodeTable
      codes={codes}
      onNew={() => openEdit()}
      onEdit={openEdit}
      onPreview={openPreview}
      onShowQR={openQR}
      onRevoke={revokeCode}
    />
  );
}

// RevokeConfirm —— "turn off" cannot be undone (a turned-off code never works again), so it asks
// first, naming the code and what happens to the people who hold it.
function RevokeConfirm({ code, onCancel, revoke }: {
  code: CodeView | null; onCancel: () => void; revoke: (id: string) => Promise<unknown>;
}) {
  const t = useTranslations('adminAccess.codeNames');
  return code ? (
    <DangerConfirm
      title={t('revokeTitle', { code: code.code })}
      body={t('revokeBody', { code: code.code, label: code.label })}
      confirmLabel={t('revokeConfirm')}
      // Close first: the dialog hands focus back to TURN OFF, so when the revoked code's button
      // leaves, the card moves focus to its row (CodeCard RevokeControl). The toast reports the end.
      onConfirm={() => { onCancel(); return revoke(code.id); }}
      onCancel={onCancel}
      testId="code-revoke-confirm"
    />
  ) : null;
}

function EmptyState() {
  const t = useTranslations('adminAccess');
  return (
    // No codes yet: say what a code is for and point at the one control above.
    <p className="font-serif text-body italic text-(--color-muted)" data-testid="code-list">
      {t('codes.empty')}{' '}{t('codeUi.emptyMake')}
    </p>
  );
}

// FilteredEmpty —— there are codes, just none in this filter / search. A search names its words
// (the one no-match line); a chip filter alone says the filter.
const FILTERED_KEY: Record<string, 'codes.noMatch' | 'codes.filterEmpty'> = { true: 'codes.noMatch', false: 'codes.filterEmpty' };

function FilteredEmpty({ q }: { q: string | undefined }) {
  const t = useTranslations('adminAccess');
  const query = q ?? '';
  return (
    <p className="sm-no-match" data-testid="code-list-filtered-empty">
      {t(FILTERED_KEY[String(query.trim() !== '')]!, { query })}
    </p>
  );
}

function CodeCreateModalSlot({
  open, editing, onClose, createCode, updateQuotas,
}: {
  open: boolean;
  editing: CodeView | null;
  onClose: () => void;
  createCode: CodesHook['createCode'];
  updateQuotas: CodesHook['updateQuotas'];
}) {
  const t = useTranslations('adminAccess');
  const toast = useToast();
  // modal: success → toast + close; failure → thrown to the modal, which says it (under the code or
  // address field when the server names one, otherwise reported) and **stays open** (it used to
  // call onClose either way, so a failure silently closed and looked like a success).
  const onCreate = useCallback(async (input: Parameters<CodesHook['createCode']>[0]) => {
    await createCode(input);
    toast.success(t('codes.toast.created', { code: input.code }));
    onClose();
  }, [createCode, onClose, toast, t]);
  const onUpdateQuotas = useCallback(
    async (id: string, input: Parameters<CodesHook['updateQuotas']>[1]) => {
      await updateQuotas(id, input);
      toast.success(t('codes.toast.quotasUpdated'));
      onClose();
    }, [updateQuotas, onClose, toast, t]);
  return open ? (
    <CodeCreateModal
      existing={editing}
      onClose={onClose}
      onCreate={onCreate}
      onUpdateQuotas={onUpdateQuotas}
    />
  ) : null;
}

function ModalSlot({
  code, kind, onClose,
}: { code: CodeView | null; kind: 'qr' | 'preview'; onClose: () => void }) {
  return code
    ? <ModalForKind code={code} kind={kind} onClose={onClose} />
    : null;
}

function ModalForKind({
  code, kind, onClose,
}: { code: CodeView; kind: 'qr' | 'preview'; onClose: () => void }) {
  return kind === 'qr'
    ? <CodeQRModal code={code} onClose={onClose} />
    : <VisitorPreviewModal code={code} onClose={onClose} />;
}
