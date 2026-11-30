// NewDraftModal — the owner starts a resume draft by hand (company + role) and picks where it
// starts from ("从哪份开始"): one of the masters (the default pre-selected, or the master the modal
// was opened on) or blank. The draft is a copy — editing it never touches the master.
// docs/design/resume-masters.md.

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { LoadMore } from '@/components/admin/LoadMore';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { createManualDraft, type CreatedDraft } from '@/lib/admin/create-draft';
import {
  BLANK, DEFAULT, mastersPage, offerDefault, startChoice, type MasterView,
} from '@/lib/admin/use-resume-masters';
import { usePaged } from '@/lib/state/create-paged-store';
import { useActionState } from '@/lib/ui/use-action';

type Props = { onClose: () => void; onCreated: (d: CreatedDraft) => void; preselect?: string };

export function NewDraftModal({ onClose, onCreated, preselect = '' }: Props) {
  const t = useTranslations('adminJobs');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const masters = usePaged(mastersPage);
  const start = startChoice(picked, preselect, masters.items, masters.hasMore);
  const [run, busy] = useActionState();
  // The create button stays enabled: an empty company is named under its field on submit, in an
  // always-mounted status line, and the field takes focus (focus-field.ts).
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  const create = () => {
    void run(
      async () => { onCreated(await createManualDraft({ company, role, start })); },
      { key: 'draft-create', success: t('drafts.created') },
    );
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    gate([{ key: 'drafts.companyRequired', testid: 'new-draft-company', value: company }], create);
  };
  const formId = useId();
  return (
    <ModalShell
      onClose={onClose} kicker={t('drafts.newKicker')} title={t('drafts.newTitle')}
      footer={<Footer formId={formId} busy={busy} label={t('drafts.newCreate')} />}
    >
      <form id={formId} data-testid="new-draft-form" onSubmit={submit} className="px-6 py-6 space-y-6">
        <div>
          <Field
            label={t('drafts.newCompany')} testid="new-draft-company"
            value={company} onChange={setCompany} autoFocus
          />
          <p id={reasonId} className="sm-status-line mono text-meta text-(--color-accent) mt-1">
            {missing === null ? null : t(missing.key)}
          </p>
        </div>
        <Field
          label={t('drafts.newRole')} testid="new-draft-role"
          value={role} onChange={setRole}
        />
        <StartPicker
          masters={masters.items} withDefault={offerDefault(masters.items, masters.hasMore)}
          start={start} onPick={setPicked}
        />
        <LoadMore page={masters} testid="new-draft-masters-more" />
      </form>
    </ModalShell>
  );
}

// StartPicker —— one radio per master, then blank.
function StartPicker({ masters, withDefault, start, onPick }: {
  masters: readonly MasterView[]; withDefault: boolean; start: string; onPick: (id: string) => void;
}) {
  const t = useTranslations('adminJobs.drafts');
  return (
    <fieldset className="space-y-2">
      <legend className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-2">{t('newFrom')}</legend>
      {withDefault && (
        <StartOption id={DEFAULT} checked={start === DEFAULT} onPick={onPick}>{t('newFromDefault')}</StartOption>
      )}
      {masters.map((m) => (
        <StartOption key={m.id} id={m.id} checked={start === m.id} onPick={onPick}>
          {t('newFromMaster', { name: m.name })}
          {m.is_default && <span className="sm-pill is-accent ml-2">{t('defaultBadge')}</span>}
        </StartOption>
      ))}
      <StartOption id={BLANK} checked={start === BLANK} onPick={onPick}>{t('newFromBlank')}</StartOption>
      <p className="sm-reading text-(--color-muted) text-small">{t('newFromHint')}</p>
    </fieldset>
  );
}

function StartOption({ id, checked, onPick, children }: {
  id: string; checked: boolean; onPick: (id: string) => void; children: React.ReactNode;
}) {
  return (
    <label className="sm-hit flex items-center gap-3 border border-(--color-rule) rounded-[2px] px-3 py-2 cursor-pointer has-[:checked]:border-(--color-accent)">
      <input
        type="radio" name="draft-start" data-testid={`new-draft-master-${id}`}
        checked={checked} onChange={() => onPick(id)}
      />
      <span className="font-serif text-small text-(--color-ink)">{children}</span>
    </label>
  );
}

function Field({
  label, testid, value, onChange, autoFocus,
}: {
  label: string; testid: string; value: string;
  onChange: (v: string) => void; autoFocus?: boolean;
}) {
  return (
    <div>
      <label className="block">
        <span className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-2 block">
          {label}
        </span>
        <input
          data-testid={testid}
          className="sm-field-input"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

// Footer —— in the shell's pinned foot; create points back at the form with `form=`.
function Footer({
  formId, busy, label,
}: { formId: string; busy: boolean; label: string }) {
  const t = useTranslations('adminShell.codeModal');
  const close = useModalClose();
  return (
    <>
      <button type="button" onClick={close} className="sm-btn sm-btn-ghost" data-testid="new-draft-cancel">{t('cancel')}</button>
      <button
        type="submit" form={formId}
        data-testid="new-draft-create"
        aria-busy={busy}
        className="sm-btn sm-btn-solid sm-pending"
      >
        {label}
      </button>
    </>
  );
}
