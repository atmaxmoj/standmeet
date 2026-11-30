// SetupProviderFields — the "your AI" step's controls: which provider (native radios), its key,
// and the model behind a disclosure. Split out of SetupForm (max-lines); layout + copy only.

'use client';

import { useTranslations } from 'next-intl';

import { SecretInput } from '@/components/atoms/SecretInput';
import { Field } from '@/components/auth/Field';
import { SETUP_PROVIDERS, type SetupFormHook } from '@/lib/auth/use-setup-form';

const FIRST = SETUP_PROVIDERS.slice(0, 2);
const REST = SETUP_PROVIDERS.slice(2);

// Native radios in a fieldset (MWG W24): arrow keys move the pick, one Tab stop for the group.
// The heading above names the group; the recommended answer comes first, the rest folded.
export function ProviderChoice({ form, labelledBy }: { form: SetupFormHook; labelledBy: string }) {
  const t = useTranslations('auth.setup.design');
  const pickedRest = REST.some((p) => p.id === form.form.aiProvider);
  return (
    <fieldset className="flex flex-col gap-2 border-0 p-0 m-0 min-w-0" aria-labelledby={labelledBy}>
      {FIRST.map((p, i) => (
        <ProviderOption
          key={p.id} id={p.id} label={p.label} note={i === 0 ? t('aiRecommended') : ''}
          on={form.form.aiProvider === p.id} onPick={() => form.pickProvider(p.id)}
        />
      ))}
      <details open={pickedRest} className="pt-2">
        <summary className="sm-hit mono text-meta tracking-[0.08em] text-(--color-muted) cursor-pointer"><span className="sm-g-more">{t('aiOthers')}</span></summary>
        <div className="flex flex-col gap-2 mt-2">
          {REST.map((p) => (
            <ProviderOption
              key={p.id} id={p.id} label={p.label} note=""
              on={form.form.aiProvider === p.id} onPick={() => form.pickProvider(p.id)}
            />
          ))}
        </div>
      </details>
    </fieldset>
  );
}

const OPTION: Record<string, string> = {
  true: 'border-(--color-ink) text-(--color-ink)',
  // --color-muted, not --color-rule: an unpicked card's edge is the control's boundary (3:1, WCAG 1.4.11).
  false: 'border-(--color-muted) text-(--color-muted) hover:text-(--color-ink)',
};

// The radio's label holds the provider's name only. The note ("recommended") sits after </label>
// as the radio's linked hint (aria-describedby), so it is never part of the name (round 15 D6;
// the same shape as admin AIProviderParts).
function ProviderOption({ id, label, note, on, onPick }: {
  id: string; label: string; note: string; on: boolean; onPick: () => void;
}) {
  const noteId = `setup-provider-${id}-note`;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 border px-4 py-3 ${OPTION[String(on)]}`}>
      <label data-testid={`setup-provider-${id}`} className="sm-hit flex shrink-0 items-center gap-3 cursor-pointer">
        <input
          type="radio" name="setup-ai-provider" value={id} checked={on} onChange={onPick}
          aria-describedby={note !== '' ? noteId : undefined}
          className="accent-(--color-ink) shrink-0"
        />
        <span className="font-serif text-body">{label}</span>
      </label>
      <p id={noteId} className="mono text-meta text-(--color-muted) m-0 flex-1 min-w-0 basis-full sm:basis-0 sm:text-right">{note}</p>
    </div>
  );
}

const KEY_HINT_ID = 'setup-aiKey-hint';

// A key with no fixed shape gets words for its placeholder: "API key", or, for a local model that
// needs none, that it runs locally.
const PLACEHOLDER_KEY: Record<string, 'key' | 'keyLocal'> = { true: 'key', false: 'keyLocal' };

function useKeyPlaceholder(p: SetupFormHook['provider']): string {
  const t = useTranslations('auth.placeholders');
  return p.prefix === '' ? t(PLACEHOLDER_KEY[String(p.needsKey)] ?? 'key') : p.prefix;
}

export function ProviderKeyField({ form, invalid, describedBy }: {
  form: SetupFormHook; invalid: boolean; describedBy?: string;
}) {
  const t = useTranslations('auth.setup.design');
  const p = form.provider;
  const hint = p.needsKey ? t('keyWhere', { issuer: p.issuer }) : t('keyLocal');
  const placeholder = useKeyPlaceholder(p);
  return (
    <Field label={t('key', { provider: p.label })} hint={hint} hintId={KEY_HINT_ID} htmlFor="setup-aiKey">
      <SecretInput
        // The hint (where the key comes from) is read first, the error after it.
        id="setup-aiKey" invalid={invalid} describedBy={[KEY_HINT_ID, describedBy].filter(Boolean).join(' ')}
        testid="setup-ai-key" value={form.form.aiKey}
        onChange={(v) => form.setField('aiKey', v)}
        placeholder={placeholder} disabled={!p.needsKey}
        className="sm-field-input sm-mono disabled:opacity-60"
      />
    </Field>
  );
}

export function ProviderModelField({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  return (
    <details>
      {/* The summary names the field (aria-labelledby): the name is written once. */}
      <summary id="setup-ai-model-name" className="sm-hit mono text-meta tracking-[0.08em] text-(--color-muted) cursor-pointer"><span className="sm-g-more">{t('model')}</span></summary>
      <div className="mt-2">
        <input
          type="text" value={form.form.aiModel} aria-labelledby="setup-ai-model-name"
          onChange={(e) => form.setField('aiModel', e.target.value)}
          data-testid="setup-ai-model" className="sm-field-input sm-mono"
        />
      </div>
    </details>
  );
}
