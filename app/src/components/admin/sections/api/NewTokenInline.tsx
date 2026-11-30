// NewTokenInline — type a name, pick what the key may do, click create. Keeps the e2e testids
// (token-name / token-scope / token-create).

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { SelectField } from '@/components/atoms/SelectField';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import {
  KEY_SCOPE_PRESET_NAMES, keyScopePresetOf, type KeyScopePreset,
} from '@/lib/admin/use-tokens';
import { usePendingSubmit } from '@/lib/ui/use-pending';
import { useReportError } from '@/lib/ui/use-report-error';

type CreateToken = (name: string, preset?: KeyScopePreset) => Promise<void>;

type Props = {
  createToken: CreateToken;
  error: string | null;
};

export function NewTokenInline({ createToken, error }: Props) {
  const [name, setName] = useState('');
  const [preset, setPreset] = useState<KeyScopePreset>('full');
  const report = useReportError();
  const t = useTranslations('adminIntegrations.newToken');
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  // A repeat press while the create runs is ignored (two presses made two keys); the submit shows
  // aria-busy + sm-pending. An empty name sends nothing and never marks it busy: the press says why
  // under the field, marks it invalid and moves focus into it (R12 submit rule).
  const create = () => gate(
    [{ key: 'nameRequired', testid: 'token-name', value: name }],
    () => submit(() => createToken(name.trim(), preset), setName, report),
  );
  const { busy, onSubmit } = usePendingSubmit(create);
  return (
    <form onSubmit={onSubmit} className="sg-panel">
      <NameField name={name} onChange={setName} />
      {/* Always mounted and not live: the flagged field lists its id in aria-describedby, so focus
          moving into it reads the reason once. -mt-3 takes the panel's 16px row gap down to the
          4px every reason sits under its field. */}
      <p id={reasonId} data-testid="token-name-reason" className="sm-status-line sg-under -mt-3 mono text-meta text-(--color-accent)">
        {missing === null ? null : t(missing.key)}
      </p>
      {/* Key options, one disclosure down: the default fits a newcomer's own computer. The summary
          says "key options", not the field label below it, and hides the browser marker (sm-g-more
          draws ▸ / ▾ from [open]). */}
      <details className="sg-panel">
        <summary className="sg-under sm-hit list-none [&::-webkit-details-marker]:hidden cursor-pointer mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
          <span className="sm-g-more">{t('options')}</span>
        </summary>
        <div className="sg-detail-body">
          <ScopeField preset={preset} onChange={setPreset} />
        </div>
      </details>
      <ErrorBox message={error} />
      <SubmitBtn busy={busy} />
    </form>
  );
}

// submit — on success, reveal the private key + clear the label; on
// failure, report and **keep the label** (don't drop what owner just typed,
// so a retry is a straight click).
async function submit(
  create: () => Promise<void>,
  setName: (v: string) => void,
  report: (e: unknown) => void,
): Promise<void> {
  try {
    await create();
    setName('');
  } catch (e) {
    report(e);
  }
}

function NameField({ name, onChange }: { name: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminIntegrations.newToken');
  return (
    <label className="sg-row">
      <div className="sg-label">
        {t('label')}
      </div>
      <input
        type="text"
        value={name}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('namePlaceholder')}
        data-testid="token-name"
        aria-invalid={false}
        className="sg-ctl sm-field-input"
      />
    </label>
  );
}

const PRESETS = KEY_SCOPE_PRESET_NAMES;
const PRESET_LABEL = {
  full: 'scopeFull', read: 'scopeRead', content: 'scopeContent', jobscout: 'scopeJobScout',
} as const;

function ScopeField(
  { preset, onChange }: { preset: KeyScopePreset; onChange: (p: KeyScopePreset) => void },
) {
  const t = useTranslations('adminIntegrations.newToken');
  return (
    <label className="sg-row">
      <div className="sg-label">
        {t('scope')}
      </div>
      <span className="sg-ctl">
        <SelectField
          value={preset}
          onChange={(e) => onChange(keyScopePresetOf(e.target.value))}
          testid="token-scope"
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>{t(PRESET_LABEL[p])}</option>
          ))}
        </SelectField>
      </span>
    </label>
  );
}

// ErrorBox —— always mounted (role="status"), so a server error is announced when its text appears.
function ErrorBox({ message }: { message: string | null }) {
  return <p role="status" className="sm-status-line sg-under mono text-meta text-(--color-accent)">{message}</p>;
}

function SubmitBtn({ busy }: { busy: boolean }) {
  const t = useTranslations('adminIntegrations.newToken');
  return (
    <button
      type="submit"
      data-testid="token-create"
      aria-busy={busy || undefined}
      className="sm-pending sm-hit sg-under justify-self-start sm-btn sm-btn-solid"
    >
      {t('submit')}
    </button>
  );
}
