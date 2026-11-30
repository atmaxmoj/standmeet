// AIProviderPanel — "which AI answers for you" on /admin/providers. The owner picks a provider,
// pastes a key (it never comes back; only "● key set"), and model/endpoint come from the preset
// (GET /api/admin/ai-provider/presets). Switching provider refills an endpoint the owner hasn't
// edited (switchProvider, lib/inference/provider-form.ts). "clear" wipes only the key.

'use client';

import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { LoadSlot } from '@/components/admin/ListPane';
import {
  CheckResult, ClearBtn, ModelDetails, PRIMARY, ProviderChoice, ProviderOption, showCheck,
} from '@/components/admin/sections/api/AIProviderParts';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { SecretInput } from '@/components/atoms/SecretInput';
import { ModelLoaderRow } from '@/components/inference/ModelLoaderRow';
import { InlineSkeleton } from '@/components/skeletons/InlineSkeleton';
import { type AIProviderPresetView } from '@/lib/api/admin';
import {
  useAIProvider, applySaveSuccess,
  type AIProviderHook, type AIProviderName,
} from '@/lib/admin/use-ai-provider';
import {
  seededProviderForm, setEndpoint, setModel, switchProvider,
  EMPTY_DEFAULTS, type ProviderFormState,
} from '@/lib/inference/provider-form';
import { useModelList, useOwnerModelError, type ModelListHook } from '@/lib/inference/use-model-list';
import { runCheck, useOwnerCheck, type CheckState } from '@/lib/inference/owner-check';
import { usePresetsState } from '@/lib/inference/use-presets';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';
import { usePending } from '@/lib/ui/use-pending';

// The screen asks one question first — which AI answers for you — and only then the key, a check
// that it answers, and (in ProviderBookPanel) how much it may spend. Model and address sit behind a
// disclosure: the preset fills them, and a newcomer does not need to read them.
export function AIProviderPanel() {
  const hook = useAIProvider();
  const t = useTranslations('adminIntegrations.design.ai');
  useEffectErrorToast(hook.state.error);
  const check = useOwnerCheck((s) => s.state);
  const setCheck = useOwnerCheck((s) => s.set);
  return (
    <div data-testid="ai-provider-panel" className="sg-panel">
      <AdminSectionHead>{t('question')}</AdminSectionHead>
      <p className="sg-prose">{t('lead')}</p>
      <PanelBody hook={hook} check={check} onChecked={setCheck} />
    </div>
  );
}

function PanelBody({ hook, check, onChecked }: {
  hook: AIProviderHook; check: CheckState; onChecked: (c: CheckState) => void;
}) {
  const { presets, failed } = usePresetsState();
  const ready = !hook.state.loading && presets !== null;
  return ready
    ? <PanelForm hook={hook} presets={presets} check={check} onChecked={onChecked} />
    : <Loading failed={failed} />;
}

// Loading —— the form loads late: the skeleton holds its place (sm-hold) so the panels after it wait
// and are never pushed down. If the preset list failed, the slot says so and they come back.
function Loading({ failed }: { failed: boolean }) {
  return (
    <>
      <LoadSlot pending={false} failed={failed} />
      {failed ? null : <div className="sm-hold"><InlineSkeleton width="w-48" /></div>}
    </>
  );
}

// defaultsForName — look up the default endpoint for a given name in the
// fetched preset list. model has no default anymore (preset table dropped
// default_model); owner types it by hand or clicks "Load models".
function defaultsForName(
  name: string, presets: readonly AIProviderPresetView[],
) {
  const p = presets.find((x) => x.name === name);
  return p ? { endpoint: p.base_url } : EMPTY_DEFAULTS;
}

function PanelForm({
  hook, presets, check, onChecked,
}: {
  hook: AIProviderHook; presets: readonly AIProviderPresetView[];
  check: CheckState; onChecked: (c: CheckState) => void;
}) {
  // #33: seed from the SoT (hook.state.endpoint/model, what /me reports as
  // owner's saved values) rather than the preset default — reopening
  // settings should show owner's last-saved endpoint + MODEL.
  const [form, setForm] = useState<ProviderFormState>(
    () => seededProviderForm(
      hook.state.provider, hook.state.endpoint, hook.state.model,
      defaultsForName(hook.state.provider, presets).endpoint,
    ),
  );
  const [keyText, setKeyText] = useState('');
  // Failure stays **right under this button**, not in a corner toast: the
  // hand is on this button, and so is the eye (UX-82 caught the same issue
  // for gate; admin hadn't caught up yet — the second half of F-R-11).
  const [modelsError, setModelsError] = useState('');
  const models = useModelList(useOwnerModelError(setModelsError));
  return (
    <PanelFormBody
      hook={hook} presets={presets}
      form={form} setForm={setForm}
      keyText={keyText} setKeyText={setKeyText}
      models={models} modelsError={modelsError}
      check={check} onChecked={onChecked}
    />
  );
}

function PanelFormBody({
  hook, presets, form, setForm, keyText, setKeyText, models, modelsError, check, onChecked,
}: {
  check: CheckState;
  onChecked: (c: CheckState) => void;
  hook: AIProviderHook;
  presets: readonly AIProviderPresetView[];
  form: ProviderFormState;
  setForm: React.Dispatch<React.SetStateAction<ProviderFormState>>;
  keyText: string;
  setKeyText: (v: string) => void;
  models: ModelListHook;
  modelsError: string;
}) {
  return (
    <div className="sg-panel">
      <ProviderRow
        provider={form.provider} presets={presets}
        onChange={(name) => {
          setForm((p) => switchProvider(p, name, defaultsForName(name, presets)));
          models.reset();
        }}
      />
      <KeyRow keyText={keyText} setKey={setKeyText} configured={hook.state.keyConfigured}>
        <ClearBtn hook={hook} resetKey={() => setKeyText('')} />
      </KeyRow>
      <ModelDetails form={form}>
        <EndpointRow
          value={form.endpoint}
          onChange={(v) => setForm((p) => setEndpoint(p, v))}
        />
        <ModelRow
          value={form.model}
          onChange={(v) => setForm((p) => setModel(p, v))}
          models={models}
          // If a key is already saved, take the owner path (server looks up
          // its stored key); if not saved yet, send what was just typed —
          // on first-time setup the server genuinely doesn't have it (F-R-11).
          onLoad={() => void (keyText === '' && hook.state.keyConfigured
            ? models.loadOwn()
            : models.load({
              provider: form.provider, endpoint: form.endpoint, key: keyText,
            }))}
        />
        <ModelsError message={modelsError} />
      </ModelDetails>
      <ButtonsRow
        hook={hook} form={form} keyText={keyText} resetKey={() => setKeyText('')} onChecked={onChecked}
      />
      <CheckResult state={check} />
    </div>
  );
}

function ProviderRow({
  provider, presets, onChange,
}: {
  provider: AIProviderName;
  presets: readonly AIProviderPresetView[];
  onChange: (name: string) => void;
}) {
  const t = useTranslations('adminIntegrations.design.ai');
  const primary = presets.filter((p) => PRIMARY.includes(p.name));
  const rest = presets.filter((p) => !PRIMARY.includes(p.name));
  // Native radios in one fieldset (MWG forms), the same radio cards setup uses.
  return (
    <fieldset className="sg-panel border-0 p-0 m-0">
      <legend className="sr-only">{t('question')}</legend>
      {primary.map((p) => (
        <ProviderChoice key={p.name} preset={p} active={p.name === provider} onPick={onChange} />
      ))}
      {/* The other presets, one disclosure down: a newcomer reads two choices, not nine. Open by
          itself when the saved choice is one of them. */}
      <details className="sg-panel" open={rest.some((p) => p.name === provider)}>
        <summary className="sm-hit cursor-pointer font-serif text-body text-(--color-muted) hover:text-(--color-ink)">
          <span className="sm-g-more">{t('other')}</span>
        </summary>
        <div className="sg-detail-body">
          {rest.map((p) => (
            <ProviderOption key={p.name} preset={p} active={p.name === provider} note="" onPick={onChange} />
          ))}
        </div>
      </details>
    </fieldset>
  );
}


function EndpointRow({
  value, onChange,
}: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const id = useId();
  return (
    <div className="sg-row">
      <Label htmlFor={id}>{t('endpoint')}</Label>
      <input
        id={id}
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://api.example.com"
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        data-testid="ai-provider-endpoint"
        aria-invalid={false}
        className="sg-ctl sm-field-input sm-mono"
      />
    </div>
  );
}

const ADMIN_MODEL_INPUT_CLASS = 'sm-field-input sm-mono flex-1 min-w-0 max-sm:flex-none';

function ModelRow({
  value, onChange, models, onLoad,
}: {
  value: string; onChange: (v: string) => void;
  models: ModelListHook; onLoad: () => void;
}) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const fieldId = useId();
  return (
    <div className="sg-row">
      <Label htmlFor={fieldId}>{t('model')}</Label>
      <ModelLoaderRow
        value={value} onChange={onChange}
        models={models} onLoad={onLoad}
        testidPrefix="ai-provider" fieldId={fieldId}
        // the row's remaining tracks: the field grows, the load button ends on the last column line
        // on a phone the button drops under the field, so the field's placeholder is not cut
        className="sg-8 flex max-sm:flex-col max-sm:items-start sm:items-baseline gap-3"
        inputClassName={ADMIN_MODEL_INPUT_CLASS}
      />
    </div>
  );
}

function KeyRow({
  keyText, setKey, configured, children,
}: { keyText: string; setKey: (v: string) => void; configured: boolean; children: ReactNode }) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const td = useTranslations('adminIntegrations.design.ai');
  const id = useId();
  return (
    <div className="sg-row">
      <Label htmlFor={id}>{td('keyLabel')}</Label>
      <div className="sg-ctl"><SecretInput
        id={id}
        testid="ai-provider-key"
        value={keyText}
        onChange={setKey}
        placeholder={configured ? t('keyPlaceholderSet') : t('keyPlaceholderUnset')}
        autoComplete="off"
        className="sm-field-input sm-mono"
      /></div>
      <KeyHint configured={configured} typing={keyText !== ''} />
      <p className="sg-under font-serif text-small text-(--color-muted)">{td('keyHelp')}</p>
      {/* Clearing belongs to the key, away from "save and try it", so a mis-tap cannot clear it. */}
      {children}
    </div>
  );
}

// ModelsError — the message shown when the list can't be fetched, right
// under the button (the rule UX-82 set for gate). Always mounted (role=status); only its text
// changes, so the failure is announced when it appears.
function ModelsError({ message }: { message: string }) {
  return (
    <p role="status" className="sg-under sm-status-line mono text-meta text-(--color-accent)" data-testid="ai-provider-models-error">{message}</p>
  );
}

// KeyHint — only what the field's placeholder does not already say: a saved key's placeholder
// says "already set", so that case adds no second line.
function keyHintKey(configured: boolean, typing: boolean): 'hintReplace' | 'hintUnset' | null {
  return typing ? 'hintReplace' : configured ? null : 'hintUnset';
}

function KeyHint({ configured, typing }: { configured: boolean; typing: boolean }) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const k = keyHintKey(configured, typing);
  return <div className="sg-hint">{k === null ? null : t(k)}</div>;
}

function ButtonsRow({
  hook, form, keyText, resetKey, onChecked,
}: {
  hook: AIProviderHook; form: ProviderFormState; keyText: string; resetKey: () => void;
  onChecked: (c: CheckState) => void;
}) {
  const toast = useToast();
  return (
    <div className="sg-row pt-2">
      <SaveBtn hook={hook} form={form} keyText={keyText} toast={toast} resetKey={resetKey} onChecked={onChecked} />
    </div>
  );
}

// AI_PROVIDER_REASON_ID —— the save row's reason line; the flagged field lists it in aria-describedby.
const AI_PROVIDER_REASON_ID = 'ai-provider-save-reason';

function SaveBtn({
  hook, form, keyText, toast, resetKey, onChecked,
}: {
  hook: AIProviderHook;
  form: ProviderFormState;
  keyText: string;
  toast: ReturnType<typeof useToast>;
  resetKey: () => void;
  onChecked: (c: CheckState) => void;
}) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const td = useTranslations('adminIntegrations.design.ai');
  // Save stays pressable (MWG forms): a press with a field missing says which one and focuses it.
  const tr = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(AI_PROVIDER_REASON_ID);
  const save = () => void runSave(hook, form, keyText, toast, resetKey, t('savedToast'), onChecked);
  const onSave = () => gate(requiredFields(form), save);
  return (
    <>
      <SaveButton saving={hook.state.saving} onSave={onSave} label={td('save')} />
      <p id={AI_PROVIDER_REASON_ID} className="sg-under mono text-meta text-(--color-accent)" data-testid="ai-provider-save-reason">
        {missing && tr(missing.key)}
      </p>
    </>
  );
}

function requiredFields(form: ProviderFormState): Required[] {
  return [
    { key: 'endpoint', testid: 'ai-provider-endpoint', value: form.endpoint },
    { key: 'model', testid: 'ai-provider-model', value: form.model },
  ];
}

// Pending, not disabled and not relabelled: aria-busy + sm-pending's "…" while the save runs, a
// repeat press ignored, the name stays "save".
function SaveButton({ saving, onSave, label }: { saving: boolean; onSave: () => void; label: string }) {
  const pending = usePending(saving);
  return (
    <button
      type="button"
      {...pending.props(onSave)}
      data-testid="ai-provider-save"
      // This hand-copied mono/uppercase/bg-ink/hover-accent string is exactly
      // `.sm-btn.sm-btn-solid`. Copying it in each place is why the same page
      // ended up with three button looks — use the atom, stop copying.
      className="sg-at-3 justify-self-start sm-btn sm-btn-solid sm-btn-sm sm-pending"
    >
      {label}
    </button>
  );
}

// After a save that went through, the provider is asked for its models: that answer is the check.
async function runSave(
  hook: AIProviderHook, form: ProviderFormState, keyText: string,
  toast: ReturnType<typeof useToast>, resetKey: () => void, savedMsg: string,
  onChecked: (c: CheckState) => void,
): Promise<void> {
  const ok = await hook.save({
    provider: form.provider,
    endpoint: form.endpoint.trim(),
    model: form.model.trim(),
    key: keyText,
  });
  applySaveSuccess(ok, resetKey, () => toast.success(savedMsg));
  ok && onChecked(await runCheck());
  ok && showCheck();
}

// Label —— a row's name. With htmlFor it is a real <label> tied to its field (the model row passes
// ModelLoaderRow's fieldId); without it, it is a plain caption.
function Label({ children, htmlFor }: { children: string; htmlFor?: string }) {
  return htmlFor === undefined
    ? <div className="sg-label">{children}</div>
    : <label htmlFor={htmlFor} className="sg-label">{children}</label>;
}
