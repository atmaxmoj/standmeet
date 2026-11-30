// ProviderAddForm — add one more entry to the book.
//
// Same fields as the "default entry" form above (preset / endpoint / model
// / key), plus one label — the name owner picks himself, which is what
// shows in code and role dropdowns. Picking a preset auto-fills its base
// URL; once owner edits it, it stops being overwritten (same rule as
// above).

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { SecretInput } from '@/components/atoms/SecretInput';
import { SelectField } from '@/components/atoms/SelectField';
import type { AIProviderPresetView } from '@/lib/api/admin';
import type { CreateProviderInput } from '@/lib/admin/use-providers';
import { endpointForPreset } from '@/lib/inference/use-presets';
import { useActionState } from '@/lib/ui/use-action';
import { idInputFor } from '@/lib/ui/identifier-input';

interface FormState {
  label: string;
  provider: string;
  endpoint: string;
  model: string;
  key: string;
}

function seed(presets: readonly AIProviderPresetView[]): FormState {
  const first = presets[0]?.name ?? 'anthropic';
  return {
    label: '', provider: first, endpoint: endpointForPreset(first, presets),
    model: '', key: '',
  };
}

export function ProviderAddForm({
  presets, create,
}: {
  presets: readonly AIProviderPresetView[];
  create: (input: CreateProviderInput) => Promise<unknown>;
}) {
  const t = useTranslations('adminIntegrations.providerBook');
  const [form, setForm] = useState<FormState>(() => seed(presets));
  const [run, busy] = useActionState();
  // The button stays enabled: a click with no label says why inline instead of sending.
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  const add = () => run(
    async () => {
      await create({ ...form, label: form.label.trim(), model: form.model.trim() });
      setForm(seed(presets));
    },
    { key: 'provider-add', success: t('addHeading') },
  );
  // An empty label puts focus in the label field, which reads out the reason line it points at.
  const submit = () => gate([{ key: 'labelRequired', testid: 'provider-new-label', value: form.label }], add);
  return (
    <div
      className="sg-panel sg-rule"
      data-testid="provider-add-form"
    >
      <Kicker text={t('addHeading')} />
      <Fields form={form} setForm={setForm} presets={presets} labelReason={missing ? reasonId : undefined} />
      <AddButton busy={busy} onClick={() => void submit()} label={t('add')} />
      {/* Always mounted and not live: focus moving into the label field reads it once. */}
      <p id={reasonId} className="sg-under mono text-meta text-(--color-accent)" data-testid="provider-new-reason">
        {missing ? t(missing.key) : null}
      </p>
    </div>
  );
}

function Fields({
  form, setForm, presets, labelReason,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  presets: readonly AIProviderPresetView[];
  // The reason line's id while the label is missing; undefined otherwise.
  labelReason?: string;
}) {
  const t = useTranslations('adminIntegrations.providerBook');
  const hintId = useId();
  return (
    <div className="sg-panel">
      <Field label={t('label')}>
        <TextInput
          testid="provider-new-label" value={form.label} reason={labelReason} hint={hintId}
          onChange={(label) => setForm((p) => ({ ...p, label }))}
        />
      </Field>
      {/* The hint is its own line, outside the label element, so the field's name stays the label alone;
          the field points at it with aria-describedby. */}
      <p id={hintId} className="sg-under sm-field-hint">{t('labelHint')}</p>
      <Field label={t('fieldProvider')}>
        <PresetSelect
          presets={presets} value={form.provider}
          onChange={(provider) => setForm((p) => ({
            ...p, provider, endpoint: endpointForPreset(provider, presets),
          }))}
        />
      </Field>
      <Field label={t('fieldEndpoint')}>
        <TextInput
          testid="provider-new-endpoint" value={form.endpoint}
          onChange={(endpoint) => setForm((p) => ({ ...p, endpoint }))}
        />
      </Field>
      <Field label={t('fieldModel')}>
        <TextInput
          testid="provider-new-model" value={form.model}
          onChange={(model) => setForm((p) => ({ ...p, model }))}
        />
      </Field>
      <KeyField label={t('fieldApiKey')} value={form.key} onChange={(key) => setForm((p) => ({ ...p, key }))} />
    </div>
  );
}

// KeyField —— the label names the key by id and does not wrap it: wrapped, it also held
// SecretInput's eye button, and the field's name read "api key show".
// A trailing password field makes Chrome read the whole form as a login and autofill the saved
// email as "username" into the field before it. "new-password" (SecretInput's default) stops that.
function KeyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="sg-row">
      <label htmlFor={id} className="sg-label">{label}</label>
      <span className="sg-ctl">
        <SecretInput
          id={id} testid="provider-new-key" value={value} onChange={onChange} name="field-provider-new-key"
          className="sm-field-input sm-mono"
        />
      </span>
    </div>
  );
}

function PresetSelect({
  presets, value, onChange,
}: {
  presets: readonly AIProviderPresetView[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <SelectField
      testid="provider-new-provider"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full"
      mono
    >
      {presets.map((p) => (
        <option key={p.name} value={p.name}>{p.label}</option>
      ))}
    </SelectField>
  );
}

function TextInput({
  testid, value, onChange, reason, hint,
}: {
  testid: string; value: string; onChange: (v: string) => void; reason?: string;
  hint?: string;
}) {
  // The plain fields get a name the browser can't match to a saved profile (see KeyField).
  return (
    <input
      {...idInputFor(testid)}
      data-testid={testid}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={reason !== undefined}
      aria-describedby={describedBy(hint, reason)}
      autoComplete="off"
      name={`field-${testid}`}
      className="sm-field-input sm-mono"
    />
  );
}

// describedBy —— the hint's id and, while the field is missing, the reason line's id.
function describedBy(...ids: (string | undefined)[]): string | undefined {
  const list = ids.filter((id) => id !== undefined);
  return list.length > 0 ? list.join(' ') : undefined;
}

function Field({
  label, children,
}: { label: string; children: React.ReactNode }) {
  return (
    <label className="sg-row">
      <Kicker text={label} />
      <span className="sg-ctl">{children}</span>
    </label>
  );
}

function AddButton({
  busy, onClick, label,
}: { busy: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      data-testid="provider-new-add"
      aria-busy={busy}
      onClick={onClick}
      className="sg-under justify-self-start sm-btn sm-btn-solid sm-btn-sm sm-hit sm-pending"
    >
      {label}
    </button>
  );
}

function Kicker({ text }: { text: string }) {
  return (
    <div className="sg-label">
      {text}
    </div>
  );
}
