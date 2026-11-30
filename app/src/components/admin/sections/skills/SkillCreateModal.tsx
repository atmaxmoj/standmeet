// SkillCreateModal — the "new skill" modal for /admin/skills. Extracted from SkillsSection so
// that file stays under the presentation line budget; the create flow (name / description /
// prompt + submit) is self-contained here.

'use client';

import { useCallback, useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Btn } from '@/components/admin/atoms/Btn';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { type CreateSkillInput } from '@/lib/admin/use-skills';
import { usePendingSubmit } from '@/lib/ui/use-pending';
import { useReportError } from '@/lib/ui/use-report-error';
import { useToast } from '@/lib/ui/toast';

export function SkillCreateModal({
  onClose, onCreate,
}: {
  onClose: () => void;
  onCreate: (input: CreateSkillInput) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const t = useTranslations('adminIntegrations.skills');
  const formId = useId();
  const tr = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(SKILL_REASON_ID);
  // A name already installed is said under the name field, which takes focus.
  const nameErr = useFieldError('name', 'skill-field-name', name);
  const submit = useSkillSubmit({ name, description, prompt, onClose, onCreate, take: nameErr.take });
  const fields: Required[] = [
    { key: 'skillName', testid: 'skill-field-name', value: name },
    { key: 'skillPrompt', testid: 'skill-field-prompt', value: prompt },
  ];
  // A repeat press while the create runs is ignored; the submit shows aria-busy + sm-pending. The
  // create's promise decides how long; a missing field starts nothing, so the submit is not busy.
  const { busy, onSubmit } = usePendingSubmit(() => {
    let job: Promise<void> | undefined;
    gate(fields, () => { job = submit(); });
    return job;
  });
  return (
    <ModalShell
      onClose={onClose} title={t('modalTitle')} maxWidth={640} testId="skill-create-modal"
      footer={<SkillModalFooter formId={formId} reason={missing && tr(missing.key)} busy={busy} />}
    >
      <form id={formId} noValidate className="p-6 flex flex-col gap-4" onSubmit={onSubmit}>
        <SkillField
          id="name" label={t('fieldName')} value={name} onChange={setName}
          placeholder={t('namePlaceholder')}
        >
          <FieldReason id={nameErr.reasonId} text={nameErr.reason} />
        </SkillField>
        <SkillField
          id="description"
          label={t('fieldDescription')}
          value={description}
          onChange={setDescription}
          placeholder={t('descriptionPlaceholder')}
        />
        <SkillPromptField value={prompt} onChange={setPrompt} />
      </form>
    </ModalShell>
  );
}

// useSkillSubmit —— success → toast + close; failure → report + stays open, so the owner sees the
// error, fixes it, and retries.
// take —— a failure about the name (already installed) is said under that field instead.
function useSkillSubmit({ name, description, prompt, onClose, onCreate, take }: {
  name: string; description: string; prompt: string;
  onClose: () => void; onCreate: (input: CreateSkillInput) => Promise<void>;
  take: (e: unknown) => boolean;
}) {
  const toast = useToast();
  const report = useReportError();
  const t = useTranslations('adminIntegrations.skills');
  return useCallback(async () => {
    try {
      await onCreate({ name, description, prompt });
      toast.success(t('createdToast', { name }));
      onClose();
    } catch (e) {
      take(e) || report(e);
    }
  }, [name, description, prompt, onCreate, onClose, toast, report, t, take]);
}

// SkillModalFooter —— in the shell's pinned foot. The submit stays pressable: a press with a
// required field empty names it here (always mounted, so the change is announced) and focuses it.
// The line's id joins the flagged field's aria-describedby.
const SKILL_REASON_ID = 'skill-create-reason';

function SkillModalFooter({ formId, reason, busy }: { formId: string; reason: string | null; busy: boolean }) {
  const t = useTranslations('adminIntegrations.skills');
  const close = useModalClose();
  return (
    <>
      <p id={SKILL_REASON_ID} className="basis-full order-first sm-status-line mono text-meta text-(--color-accent)" data-testid="skill-create-reason">
        {reason}
      </p>
      <Btn kind="ghost" onClick={close}>{t('cancel')}</Btn>
      <button
        type="submit" form={formId} data-testid="skill-create-submit" aria-busy={busy || undefined}
        className="sm-pending sm-btn sm-btn-solid"
      >
        {t('create')}
      </button>
    </>
  );
}

// children —— right under the input, outside the <label> (the name's refusal reason).
function SkillField({
  id, label, value, onChange, placeholder, children,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string;
  children?: ReactNode;
}) {
  return (
    <div>
      <label className="flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
          {label}
        </span>
        <input
          className="sm-field-input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          data-testid={`skill-field-${id}`}
          aria-invalid={false}
        />
      </label>
      {children}
    </div>
  );
}

function SkillPromptField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminIntegrations.skills');
  return (
    <label className="flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('promptLabel')}
      </span>
      <textarea
        className="border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-small font-mono min-h-48"
        value={value}
        placeholder={t('promptPlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        data-testid="skill-field-prompt"
        aria-invalid={false}
      />
    </label>
  );
}
