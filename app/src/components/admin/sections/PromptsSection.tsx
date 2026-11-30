// PromptsSection —— /admin/prompts. Design source docs/design/project/admin.js
// PromptsSection (1176-1209). Two-column card list; the public [system] pill can't be deleted;
// create modal: name + description + body (serif textarea, body is the writing).

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState, type ReactNode } from 'react';

import { Btn } from '@/components/admin/atoms/Btn';
import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { ListPane } from '@/components/admin/ListPane';
import {
  usePrompts, type PromptsHook, type PromptView, type WritePromptInput,
} from '@/lib/admin/use-prompts';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

const SUB = 'col-span-full grid grid-cols-subgrid';
// The mark or the action at the end of a row's first line: the last two tracks, ending on the last column.
const ROW_END = 'col-span-2 sm:col-start-11 lg:col-start-9 justify-self-end mono text-meta tracking-[0.14em] uppercase';

export function PromptsSection() {
  const t = useTranslations('adminAccess');
  const hook = usePrompts();
  const [creating, setCreating] = useState(false);
  useEffectErrorToast(hook.error);
  // The root div is the section's subgrid (columns 3–12); each prompt is a subgrid row under a
  // rule: its name on the first column line, its text on a seven-track measure.
  return (
    <div>
      <SectionHeader
        kicker={t('prompts.kicker')}
        slug="prompts"
        count={titleCount(hook)}
        action={<NewPromptBtn onClick={() => setCreating(true)} />}
      />
      <Intro />
      <PromptsBody hook={hook} />
      {creating && (
        <PromptCreateModal onClose={() => setCreating(false)} onCreate={hook.createPrompt} />
      )}
    </div>
  );
}

function NewPromptBtn({ onClick }: { onClick: () => void }) {
  const t = useTranslations('adminAccess');
  return (
    <button
      type="button"
      data-testid="prompt-new"
      onClick={onClick}
      className={HEADER_ACTION_CLS}
    >
      {t('prompts.new')}
    </button>
  );
}

function titleCount(hook: PromptsHook): string {
  return hook.status === 'ready' ? `${hook.prompts.length}` : '';
}

function Intro() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-8 lg:col-span-7">
      {t('prompts.intro')}
    </p>
  );
}

function PromptsBody({ hook }: { hook: PromptsHook }) {
  return (
    <ListPane status={hook.status} count={hook.prompts.length} empty={<EmptyPrompts />}>
      <PromptList hook={hook} />
    </ListPane>
  );
}

function PromptList({ hook }: { hook: PromptsHook }) {
  return (
    <ul
      className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule)`}
      data-testid="prompt-list"
    >
      {hook.prompts.map((p) => (
        <li key={p.id} data-row="prompt"data-testid={`prompt-row-${p.name}`} className={SUB}>
          <PromptCard prompt={p} onDelete={hook.deletePrompt} />
        </li>
      ))}
    </ul>
  );
}

function EmptyPrompts() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body italic text-(--color-muted)" data-testid="prompt-list">
      {t('prompts.empty')}
    </p>
  );
}

function PromptCard({
  prompt, onDelete,
}: { prompt: PromptView; onDelete: (id: string) => Promise<void> }) {
  return (
    <article className={`${SUB} gap-y-2 py-4 border-t border-(--color-rule)`}>
      <PromptCardHead prompt={prompt} onDelete={onDelete} />
      {prompt.description && (
        <p className="col-span-full lg:col-span-7 font-serif text-small text-(--color-muted)">{prompt.description}</p>
      )}
      <PromptCardBody body={prompt.body} />
    </article>
  );
}

function PromptCardHead({
  prompt, onDelete,
}: { prompt: PromptView; onDelete: (id: string) => Promise<void> }) {
  const t = useTranslations('adminAccess');
  return (
    <div className={`${SUB} items-baseline`}>
      <h2 className="col-span-4 sm:col-span-8 lg:col-span-6 font-serif text-lead">{prompt.name}</h2>
      {prompt.is_builtin && (
        <span
          className={`${ROW_END} text-(--color-muted)`}
          data-testid="prompt-system-pill"
        >
          {t('common.systemPill')}
        </span>
      )}
      {!prompt.is_builtin && <PromptDeleteBtn prompt={prompt} onDelete={onDelete} />}
    </div>
  );
}

function PromptDeleteBtn({
  prompt, onDelete,
}: { prompt: PromptView; onDelete: (id: string) => Promise<void> }) {
  const t = useTranslations('adminAccess');
  const run = useAction();
  // A delete cannot be undone (no trash) → it asks in place first; both success/failure end with a
  // toast (the owner must know when a delete didn't take).
  const handleDelete = useCallback(
    () => run(() => onDelete(prompt.id), { success: t('prompts.toast.deleted', { name: prompt.name }) }),
    [onDelete, prompt.id, prompt.name, run, t],
  );
  return (
    <ConfirmDelete
      label={t('common.delete')} name={prompt.name} testId={`prompt-delete-${prompt.name}`}
      onConfirm={handleDelete}
      className="col-span-full sm:col-span-4 sm:col-start-9 lg:col-start-7 justify-self-end"
    />
  );
}

function PromptCardBody({ body }: { body: string }) {
  const preview = body.length > 220 ? `${body.slice(0, 220)}…` : body;
  return (
    <blockquote className="col-span-full lg:col-span-7 m-0 font-serif italic text-small text-(--color-ink)">
      {preview}
    </blockquote>
  );
}

function PromptCreateModal({
  onClose, onCreate,
}: {
  onClose: () => void;
  onCreate: (input: WritePromptInput) => Promise<PromptView>;
}) {
  const t = useTranslations('adminAccess');
  const formId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [body, setBody] = useState('');
  const create = usePromptCreate({ name, description, body, onClose, onCreate });
  return (
    <ModalShell
      onClose={onClose} title={t('prompts.modalTitle')} maxWidth={640} testId="prompt-create-modal"
      footer={<PromptModalFooter formId={formId} busy={create.busy} reason={create.reason} />}
    >
      <form
        id={formId} noValidate className="p-6 flex flex-col gap-4"
        onSubmit={(e) => { e.preventDefault(); create.submit(); }}
      >
        <PromptField
          id="name"
          label={t('prompts.fields.name')}
          value={name}
          onChange={setName}
          placeholder={t('prompts.namePlaceholder')}
        >
          <FieldReason id={create.nameErr.reasonId} text={create.nameErr.reason} />
        </PromptField>
        <PromptField
          id="description"
          label={t('prompts.fields.description')}
          value={description}
          onChange={setDescription}
          placeholder={t('prompts.descPlaceholder')}
        />
        <PromptBodyField value={body} onChange={setBody} />
      </form>
    </ModalShell>
  );
}

// children —— what sits right under the input (the name's refusal reason).
function PromptField({
  id, label, value, onChange, placeholder, children,
}: {
  id: string; label: string; value: string;
  onChange: (v: string) => void; placeholder?: string; children?: ReactNode;
}) {
  // children sit outside the <label>, so they do not join the field's accessible name.
  return (
    <div>
      <label className="flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{label}</span>
        <input
          className="sm-field-input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          data-testid={`prompt-field-${id}`}
        />
      </label>
      {children}
    </div>
  );
}

function PromptBodyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminAccess');
  return (
    <label className="flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('prompts.bodyLabel')}</span>
      <textarea
        className="border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-body font-serif min-h-48"
        value={value}
        placeholder={t('prompts.bodyPlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        data-testid="prompt-field-body"
      />
    </label>
  );
}

// usePromptCreate —— the submit stays enabled: a press with an empty required field says which one
// inline and puts focus in it (MWG forms). Success → toast + close; failure → run reports it and
// the modal stays open, so the owner can fix and retry.
function usePromptCreate({ name, description, body, onClose, onCreate }: {
  name: string; description: string; body: string;
  onClose: () => void; onCreate: (input: WritePromptInput) => Promise<PromptView>;
}) {
  const t = useTranslations('adminAccess');
  const toast = useToast();
  const [run, busy] = useActionState();
  const { missing, gate } = useRequiredGate(PROMPT_REASON_ID);
  // A name that is already taken is said under the name field, which takes focus.
  const nameErr = useFieldError('name', 'prompt-field-name', name);
  const create = useCallback(async () => {
    await onCreate({ name, description, body });
    toast.success(t('prompts.toast.created', { name }));
    onClose();
  }, [name, description, body, onCreate, onClose, toast, t]);
  const fields: Required[] = [
    { key: 'common.nameRequired', testid: 'prompt-field-name', value: name },
    { key: 'common.bodyRequired', testid: 'prompt-field-body', value: body },
  ];
  const submit = () => gate(fields, () => void run(nameErr.guard(create), { key: 'prompt-create' }));
  return { submit, busy, reason: missing && t(missing.key), nameErr };
}

// PROMPT_REASON_ID —— the footer's reason line; the field a failed press flags lists it.
const PROMPT_REASON_ID = 'prompt-create-reason';

function PromptModalFooter({ formId, busy, reason }: { formId: string; busy: boolean; reason: string | null }) {
  const t = useTranslations('adminAccess');
  const close = useModalClose();
  return (
    <>
      <p id={PROMPT_REASON_ID} className="basis-full order-first sm-status-line mono text-meta text-(--color-accent)" data-testid="prompt-create-reason">
        {reason}
      </p>
      <Btn kind="ghost" onClick={close}>{t('common.cancel')}</Btn>
      <button
        type="submit" form={formId}
        data-testid="prompt-create-submit"
        aria-busy={busy}
        className="sm-pending sm-btn sm-btn-solid"
      >
        {t('prompts.create')}
      </button>
    </>
  );
}
