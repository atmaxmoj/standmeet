// MasterModals —— the masters strip's dialog: name a master (new or rename). A delete needs no
// dialog: it goes to the trash at once and the toast offers restore (MastersStrip).

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ModalShell } from '@/components/admin/modals/ModalShell';
import { useRequiredGate } from '@/components/admin/sections/focus-field';

// NAME_MODAL —— the two uses differ only in words and test hooks.
const NAME_MODAL = {
  new: { title: 'newTitle', submit: 'create', input: 'new-master-name', button: 'new-master-create' },
  rename: { title: 'renameTitle', submit: 'save', input: 'master-rename-input', button: 'master-rename-save' },
} as const;

// busy —— the caller's save is in flight: the submit shows aria-busy + sm-pending (the caller's keyed
// run ignores a repeat press).
export function MasterNameModal({ kind, initial, onClose, onSubmit, busy = false }: {
  kind: 'new' | 'rename'; initial: string; onClose: () => void; onSubmit: (name: string) => void; busy?: boolean;
}) {
  const t = useTranslations('adminJobs.masters');
  const [name, setName] = useState(initial);
  const v = NAME_MODAL[kind];
  const formId = useId();
  const reasonId = `${formId}-reason`;
  // The submit stays enabled: an empty name is named in the reason line and gets focus.
  const { missing, gate } = useRequiredGate(reasonId);
  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    gate([{ key: 'nameRequired', testid: v.input, value: name }], () => onSubmit(name));
  };
  // The buttons sit in the modal's pinned foot, outside the form; `form` ties submit back to it.
  // Cancel takes the shell's guarded close, so a typed name gets the discard warning.
  const foot = (close: () => void) => (
    <>
      <button type="button" onClick={close} className="sm-btn sm-btn-ghost">{t('cancel')}</button>
      <button type="submit" form={formId} aria-busy={busy} className="sm-pending sm-btn sm-btn-solid" data-testid={v.button}>
        {t(v.submit)}
      </button>
    </>
  );
  return (
    <ModalShell onClose={onClose} kicker={t('newKicker')} title={t(v.title)} footer={foot}>
      <form id={formId} onSubmit={submit} className="px-6 py-6">
        <label className="block">
          <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-2 block">{t('nameLabel')}</span>
          <input
            data-testid={v.input}
            className="sm-field-input" value={name} autoFocus onChange={(e) => setName(e.target.value)}
          />
        </label>
        {/* Always mounted and not live: focus moving into the flagged field reads it once. */}
        <p id={reasonId} className="sm-status-line mono text-meta text-(--color-accent) mt-2" data-testid={`${v.input}-reason`}>
          {missing ? t(missing.key) : null}
        </p>
      </form>
    </ModalShell>
  );
}
