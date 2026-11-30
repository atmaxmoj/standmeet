// SaveAsMasterPopover —— the composer's "set as master ▾" (docs/design/resume-masters.md): keep this
// draft's résumé as a master — overwrite the master it came from (the pre-selected choice when there
// is one), or save it as a new master with a name, optionally the default. Only resume_content is
// copied; the draft is unchanged and keeps its expiry. The current edit is saved first, so the master
// gets what is on screen.

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import type { DraftContext } from '@/lib/admin/draft-detail';
import { saveDraftAsMaster } from '@/lib/admin/use-resume-masters';
import { useActionState } from '@/lib/ui/use-action';

export function SaveAsMasterPopover({ draftId, context, beforeSave, onClose }: {
  draftId: string; context: DraftContext; beforeSave: () => Promise<void>; onClose: () => void;
}) {
  const t = useTranslations('adminJobs.masters');
  const [run, busy] = useActionState();
  const [overwrite, setOverwrite] = useState(context.basedOnId !== '');
  const [name, setName] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  // The save button stays enabled: a new master with no name is named under the name field, in an
  // always-mounted status line, and the field takes focus (focus-field.ts).
  const reasonId = useId();
  const hintId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  const onSave = (e: React.FormEvent): void => {
    e.preventDefault();
    const blank = !overwrite && name.trim() === '';
    gate([{ key: 'nameRequired', testid: 'save-master-name', value: name, failed: blank }], save);
  };
  const formId = useId();
  const save = (): void => {
    void run(async () => {
      await beforeSave();
      await saveDraftAsMaster(draftId, overwrite
        ? { mode: 'overwrite', masterId: context.basedOnId }
        : { mode: 'new', name, makeDefault });
      onClose();
    }, { key: 'save-as-master', success: t('savedAsMaster') });
  };
  // A native modal (ModalShell): it has a name field, so it needs Esc, a close button, focus inside
  // and an inert page behind it — the hand-built absolute box had none of them.
  return (
    <ModalShell
      onClose={onClose} title={t('saveAsMasterTitle')} maxWidth={420} testId="save-as-master-popover"
      footer={<Foot formId={formId} busy={busy} />}
    >
    <form id={formId} onSubmit={onSave} className="px-6 py-6 space-y-4">
      <p className="sm-reading text-(--color-muted) text-small">{t('saveAsMasterBody')}</p>
      {/* One group: the two ways to keep it, and the new master's fields under the second. */}
      <fieldset className="space-y-4 m-0 p-0 border-0 min-w-0">
      <legend className="sr-only">{t('saveAsMasterTitle')}</legend>
      {context.basedOnId !== '' && (
        <div>
          <label className="sm-hit flex gap-3 items-center text-small">
            <input type="radio" name="as-master" data-testid="save-master-overwrite" checked={overwrite} aria-describedby={hintId} onChange={() => setOverwrite(true)} />
            <span>{t('overwrite', { name: context.basedOnName })}</span>
          </label>
          <p id={hintId} className="pl-6 mono text-meta text-(--color-muted)">{t('overwriteHint')}</p>
        </div>
      )}
      <label className="sm-hit flex gap-3 items-center text-small">
        <input type="radio" name="as-master" data-testid="save-master-new" checked={!overwrite} onChange={() => setOverwrite(false)} />
        <span>{t('saveAsNew')}</span>
      </label>
      <NewMasterFields
        disabled={overwrite} name={name} onName={setName} makeDefault={makeDefault} onDefault={setMakeDefault}
        reasonId={reasonId} reason={reasonText(t, overwrite, missing)}
      />
      </fieldset>
    </form>
    </ModalShell>
  );
}

// Foot —— in the shell's pinned foot; save points back at the form with `form=`.
function Foot({ formId, busy }: { formId: string; busy: boolean }) {
  const t = useTranslations('adminJobs.masters');
  const close = useModalClose();
  return (
    <>
      <button type="button" onClick={close} className="sm-btn sm-btn-ghost sm-btn-sm" data-testid="save-master-cancel">{t('cancel')}</button>
      <button type="submit" form={formId} aria-busy={busy} className="sm-btn sm-btn-solid sm-btn-sm sm-pending" data-testid="save-master-confirm">
        {t('saveConfirm')}
      </button>
    </>
  );
}

// NewMasterFields —— part of the radio group above, so no fieldset of its own: each control takes
// `disabled` while "overwrite" is chosen.
function NewMasterFields({ disabled, name, onName, makeDefault, onDefault, reasonId, reason }: {
  disabled: boolean; name: string; onName: (v: string) => void; makeDefault: boolean; onDefault: (v: boolean) => void;
  reasonId: string; reason: string;
}) {
  const t = useTranslations('adminJobs.masters');
  return (
    <div className={`pl-6 space-y-3 ${DIM[String(disabled)]}`}>
      <label className="block">
        <span className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-2 block">{t('nameLabel')}</span>
        <input
          data-testid="save-master-name" className="sm-field-input" value={name} onChange={(e) => onName(e.target.value)}
          disabled={disabled}
        />
      </label>
      <p id={reasonId} className="sm-status-line mono text-meta text-(--color-accent)">{reason}</p>
      <label className="sm-hit flex gap-3 items-center text-small text-(--color-muted)">
        <input type="checkbox" data-testid="save-master-default" checked={makeDefault} disabled={disabled} onChange={(e) => onDefault(e.target.checked)} />
        <span>{t('makeDefault')}</span>
      </label>
    </div>
  );
}

const DIM: Record<string, string> = { true: 'opacity-50', false: '' };

// reasonText —— the status line's text. Choosing "overwrite" makes the name moot, so its reason
// stops showing.
function reasonText(t: (key: string) => string, overwrite: boolean, missing: Required | null): string {
  return overwrite || missing === null ? '' : t(missing.key);
}
