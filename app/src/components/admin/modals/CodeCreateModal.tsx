// CodeCreateModal — one modal for both "new code" and "edit existing code".
// When existing is null it calls onCreate (POST /codes); when non-null it calls
// onUpdateQuotas (PATCH /codes/:id/slug when the landing path changed, then /quotas) — the
// landing path and quotas are editable; the code string is locked (share links point at it).
// Other fields (label / scope / tags) are future work.
//
// e2e testid kept: code-form / code-input / code-label / code-tags /
// code-create / code-max-sessions / code-max-turns / code-save (added).

'use client';

import { useCallback, useId } from 'react';
import { useTranslations } from 'next-intl';

import { Btn } from '@/components/admin/atoms/Btn';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { CreateCodeFields } from '@/components/admin/modals/CreateCodeFields';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useCodeForm } from '@/lib/admin/use-code-form';
import { APIError } from '@/lib/api/api-error';
import { useAction } from '@/lib/ui/use-action';
import { usePendingSubmit } from '@/lib/ui/use-pending';

import { codeModalLabels, dispatchSave } from '@/lib/admin/use-codes';
import type { CodeView, CreateCodeInput, QuotasInput } from '@/lib/admin/use-codes';

type Props = {
  existing: CodeView | null;
  onClose: () => void;
  onCreate: (input: CreateCodeInput) => Promise<void>;
  onUpdateQuotas: (id: string, input: QuotasInput) => Promise<void>;
};

// useCodeAddressMatch —— a code's own address (/c/<slug>) that another code already uses. The
// shared slugTaken sentence names a page's short name; this field is a code's address.
function useCodeAddressMatch() {
  const t = useTranslations('adminShell.errors');
  return useCallback((e: unknown) => (e instanceof APIError && e.code === 'slug_taken' ? t('codeAddressTaken') : null), [t]);
}

export function CodeCreateModal({ existing, onClose, onCreate, onUpdateQuotas }: Props) {
  const form = useCodeForm(existing ?? undefined);
  // A code or address the server says is already used is said under that field, which takes focus.
  const errs = {
    code: useFieldError('code', 'code-input', form.values.code),
    slug: useFieldError(useCodeAddressMatch(), 'code-slug', form.values.slug),
  };
  const run = useAction();
  const save = useSave(form.toInput, existing, onCreate, onUpdateQuotas);
  const guarded = () => run(errs.code.guard(errs.slug.guard(save)), { key: 'code-save' });
  // A repeat press while the save runs is ignored; the submit shows aria-busy + sm-pending.
  const { busy, onSubmit } = usePendingSubmit(guarded);
  const labels = codeModalLabels(existing);
  const formId = useId();
  const t = useTranslations('adminAccess.codeUi.form');
  return (
    // The form sits in ModalShell's scrolling body; its buttons sit in the shell's pinned foot and
    // submit it with form={formId}, so CREATE stays on screen on a phone while the fields scroll.
    <ModalShell
      onClose={onClose}
      kicker={t(labels.kicker)}
      title={labels.editing ? labels.title : t('title')}
      maxWidth={760}
      footer={(close) => <ModalFooter editing={labels.editing} onCancel={close} formId={formId} busy={busy} />}
    >
      <form id={formId} data-testid="code-form" onSubmit={onSubmit} className="px-6 py-6 space-y-6">
        <CreateCodeFields form={form} editing={labels.editing} errs={errs} />
      </form>
    </ModalShell>
  );
}

function useSave(
  toInput: () => CreateCodeInput,
  existing: CodeView | null,
  onCreate: (input: CreateCodeInput) => Promise<void>,
  onUpdateQuotas: (id: string, input: QuotasInput) => Promise<void>,
) {
  return useCallback(
    () => dispatchSave(existing, toInput(), onCreate, onUpdateQuotas),
    [toInput, existing, onCreate, onUpdateQuotas],
  );
}

// ModalFooter —— cancel (through the shell's typed-input guard) and the submit. The submit stays
// enabled (MWG forms): the label field is `required`, so a missing name stops the submit at that
// field, focused, with the browser saying why. An edit has no label field, so it always submits.
// label is a key under adminAccess.codeUi.form.
const SUBMIT = {
  edit: { label: 'save', testid: 'code-save' },
  create: { label: 'create', testid: 'code-create' },
} as const;

function ModalFooter({ editing, onCancel, formId, busy }: {
  editing: boolean; onCancel: () => void; formId: string; busy: boolean;
}) {
  const t = useTranslations('adminShell.codeModal');
  const f = useTranslations('adminAccess.codeUi.form');
  const { label: key, testid } = editing ? SUBMIT.edit : SUBMIT.create;
  const label = f(key);
  return (
    <>
      <Btn kind="ghost" onClick={onCancel}>{t('cancel')}</Btn>
      <button
        type="submit" form={formId} data-testid={testid} aria-busy={busy || undefined}
        className="sm-pending sm-btn sm-btn-solid"
      >
        {label}
      </button>
    </>
  );
}
