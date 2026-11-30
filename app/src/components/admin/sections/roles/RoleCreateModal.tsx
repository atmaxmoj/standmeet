// RoleCreateModal —— the create modal on /admin/roles. Split out of RolesSection.tsx to
// keep it under max-lines. RoleCreateModalShell splits out the inputs; RoleField / Dropdown /
// MultiSelect are the three atoms.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { Btn } from '@/components/admin/atoms/Btn';
import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { ProviderSelect } from '@/components/admin/atoms/ProviderSelect';
import { CorpusScopePicker } from '@/components/admin/sections/corpus/CorpusScopePicker';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { useFieldError, type FieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { RoleMultiSelect } from '@/components/admin/sections/roles/RoleMultiSelect';
import { SelectField } from '@/components/atoms/SelectField';
import { useMCPServers } from '@/lib/admin/use-mcp-servers';
import { usePrompts, type PromptView } from '@/lib/admin/use-prompts';
import type { RoleView, WriteRoleInput } from '@/lib/admin/use-roles';
import { useSkills, type SkillView } from '@/lib/admin/use-skills';
import { useToast } from '@/lib/ui/toast';
import { useActionState } from '@/lib/ui/use-action';

export function RoleCreateModal({
  onClose, onCreate,
}: {
  onClose: () => void;
  onCreate: (input: WriteRoleInput) => Promise<RoleView | null>;
}) {
  const prompts = usePrompts();
  const skills = useSkills();
  const mcp = useMCPServers();
  return (
    <RoleCreateModalShell
      prompts={prompts.prompts}
      skills={skills.skills}
      mcpServers={mcp.servers}
      onClose={onClose}
      onCreate={onCreate}
    />
  );
}

function RoleCreateModalShell({
  prompts, skills, mcpServers, onClose, onCreate,
}: {
  prompts: readonly PromptView[];
  skills: readonly SkillView[];
  mcpServers: readonly { id: string; name: string }[];
  onClose: () => void;
  onCreate: (input: WriteRoleInput) => Promise<RoleView | null>;
}) {
  const t = useTranslations('adminAccess');
  const [form, setForm] = useState<WriteRoleInput>({
    name: '', description: '', greeting: '', prompt_id: null,
    provider_id: '', gas_metered: false,
    corpus_uris: [], skill_ids: [], mcp_server_ids: [],
  });
  const formId = useId();
  const create = useRoleCreate(form, onClose, onCreate);
  return (
    <ModalShell
      onClose={onClose} title={t('roleCreate.title')} maxWidth={680} testId="role-create-modal"
      footer={<RoleModalFooter formId={formId} busy={create.busy} reason={create.reason} />}
    >
      <form
        id={formId} noValidate className="p-6 flex flex-col gap-4"
        onSubmit={(e) => { e.preventDefault(); create.submit(); }}
      >
        <RoleTextFields form={form} setForm={setForm} nameErr={create.nameErr} />
        <RolePromptDropdown
          prompts={prompts}
          value={form.prompt_id}
          onChange={(v) => setForm((f) => ({ ...f, prompt_id: v }))}
        />
        <RoleProviderDropdown
          value={form.provider_id}
          onChange={(v) => setForm((f) => ({ ...f, provider_id: v }))}
        />
        <RoleCorpusURIsField
          onChange={(v) => setForm((f) => ({ ...f, corpus_uris: v }))}
        />
        <RoleMultiSelect
          label={t('roles.skillsLabel')}
          options={skills.map((s) => ({ id: s.id, label: s.name }))}
          value={form.skill_ids}
          onChange={(v) => setForm((f) => ({ ...f, skill_ids: v }))}
          testid="role-field-skills"
        />
        <RoleMultiSelect
          label={t('roles.mcpServersLabel')}
          options={mcpServers.map((m) => ({ id: m.id, label: m.name }))}
          value={form.mcp_server_ids}
          onChange={(v) => setForm((f) => ({ ...f, mcp_server_ids: v }))}
          testid="role-field-mcp-servers"
        />
      </form>
    </ModalShell>
  );
}

// RoleTextFields —— the three plain-text fields (name / description / greeting). Split out
// to keep the shell under max-lines.
function RoleTextFields({
  form, setForm, nameErr,
}: {
  form: WriteRoleInput;
  setForm: React.Dispatch<React.SetStateAction<WriteRoleInput>>;
  nameErr: FieldError;
}) {
  const t = useTranslations('adminAccess');
  return (
    <>
      <RoleField
        id="name"
        label={t('roleCreate.fields.name')}
        value={form.name}
        onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        placeholder={t('roleCreate.namePlaceholder')}
      >
        <FieldReason id={nameErr.reasonId} text={nameErr.reason} />
      </RoleField>
      <RoleField
        id="description"
        label={t('roleCreate.fields.description')}
        value={form.description}
        onChange={(v) => setForm((f) => ({ ...f, description: v }))}
        placeholder={t('roleCreate.descPlaceholder')}
      />
      <RoleField
        id="greeting"
        label={t('roleCreate.fields.greeting')}
        value={form.greeting}
        onChange={(v) => setForm((f) => ({ ...f, greeting: v }))}
        placeholder={t('roleCreate.greetingPlaceholder')}
      />
    </>
  );
}

// children —— what sits right under the input (the name's refusal reason).
function RoleField({
  id, label, value, onChange, placeholder, children,
}: {
  id: string; label: string; value: string;
  onChange: (v: string) => void; placeholder?: string; children?: React.ReactNode;
}) {
  // children sit outside the <label>, so they do not join the field's accessible name.
  return (
    <div>
      <label className="flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">{label}</span>
        <input
          className="sm-field-input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          data-testid={`role-field-${id}`}
        />
      </label>
      {children}
    </div>
  );
}

function RolePromptDropdown({
  prompts, value, onChange,
}: {
  prompts: readonly PromptView[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const t = useTranslations('adminAccess');
  return (
    <label className="flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">{t('common.prompt')}</span>
      <SelectField
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        testid="role-field-prompt"
      >
        <option value="">{t('roleCreate.promptNone')}</option>
        {prompts.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </SelectField>
    </label>
  );
}

// RoleProviderDropdown —— which provider this role runs on (empty = the owner's default
// one). The one attached to a code overrides this — that's said on the code side, not
// repeated here.
function RoleProviderDropdown({
  value, onChange,
}: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminAccess');
  return (
    <label className="flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('common.provider')}
      </span>
      <ProviderSelect
        value={value} onChange={onChange}
        inheritLabel={t('roleCreate.providerDefault')}
        testid="role-field-provider"
      />
    </label>
  );
}

// RoleCorpusURIsField —— what the new role can read: the same checkbox tree as the role card's
// corpus editor (C7), so a new role is set up the way it is later edited. The list written out
// stays reachable under the tree, closed, for a pattern the tree has no row for. The text is the
// one state; the tree reads and writes it, so a typed newline is not swallowed.
function RoleCorpusURIsField({ onChange }: { onChange: (v: string[]) => void }) {
  const t = useTranslations('adminAccess');
  const [text, setText] = useState('');
  const id = useId();
  const onText = useCallback((next: string) => {
    setText(next);
    onChange(parseURIs(next));
  }, [onChange]);
  return (
    <fieldset className="flex flex-col gap-2 m-0 p-0 border-0 min-w-0">
      <legend className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-1">
        {t('roleCreate.corpusLabel')}
      </legend>
      <CorpusScopePicker
        value={parseURIs(text)}
        onChange={(next) => onText(next.join('\n'))}
        testid="role-field-corpus-picker"
      />
      <details>
        {/* The summary's visible words name the textarea (aria-labelledby), not a hidden copy. */}
        <summary id={`${id}-name`} className="sm-hit cursor-pointer mono text-meta text-(--color-faint) hover:text-(--color-ink)">
          <span className="sm-g-more">{t('roleCreate.corpusByHand')}</span>
        </summary>
        <textarea
          id={id} aria-labelledby={`${id}-name`}
          className="mt-2 w-full border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-small font-mono min-h-24"
          value={text}
          placeholder={'wiki://thinking/**\noutput://public/**\nwriting://*'}
          onChange={(e) => onText(e.target.value)}
          spellCheck={false}
          data-testid="role-field-corpus-uris"
        />
      </details>
      <span className="mono text-meta text-(--color-faint)">
        {t('common.rawDenied')}
      </span>
    </fieldset>
  );
}

// parseURIs —— the written-out list → the role's list (one per line, trimmed, blanks dropped).
function parseURIs(text: string): string[] {
  return text.split('\n').map((s) => s.trim()).filter((s) => s !== '');
}

// RoleMultiSelect now lives in its own file — the card editor needs to reuse the same
// control (F-D-9).

// useRoleCreate —— the submit stays enabled: a press with no name says why inline and focuses the
// name field instead of sending (MWG forms).
function useRoleCreate(
  form: WriteRoleInput, onClose: () => void,
  onCreate: (input: WriteRoleInput) => Promise<RoleView | null>,
) {
  const t = useTranslations('adminAccess');
  const toast = useToast();
  const [run, busy] = useActionState();
  const { missing, gate } = useRequiredGate(ROLE_REASON_ID);
  // A name that is already taken is said under the name field, which takes focus.
  const nameErr = useFieldError('name', 'role-field-name', form.name);
  const create = useCallback(async () => {
    const created = await onCreate(form);
    created && toast.success(t('roles.toast.created', { name: form.name }));
    created && onClose();
  }, [form, onCreate, onClose, toast, t]);
  const fields: Required[] = [{ key: 'common.nameRequired', testid: 'role-field-name', value: form.name }];
  const submit = () => gate(fields, () => void run(nameErr.guard(create), { key: 'role-create' }));
  return { submit, busy, reason: missing && t(missing.key), nameErr };
}

// RoleModalFooter —— in the shell's pinned foot; the reason line is always mounted so its text is
// announced when it changes. Its id joins the flagged field's aria-describedby.
const ROLE_REASON_ID = 'role-create-reason';

function RoleModalFooter({ formId, busy, reason }: { formId: string; busy: boolean; reason: string | null }) {
  const t = useTranslations('adminAccess');
  const close = useModalClose();
  return (
    <>
      <p id={ROLE_REASON_ID} className="basis-full order-first sm-status-line mono text-meta text-(--color-accent)" data-testid="role-create-reason">
        {reason}
      </p>
      <Btn kind="ghost" onClick={close}>{t('common.cancel')}</Btn>
      <button
        type="submit" form={formId}
        data-testid="role-create-submit"
        aria-busy={busy}
        className="sm-pending sm-btn sm-btn-solid"
      >
        {t('roles.create')}
      </button>
    </>
  );
}
