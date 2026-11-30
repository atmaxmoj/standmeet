// InstanceSettingsPanel —— the owner's instance settings on /admin/system: the internal hosts this
// instance may reach, the skill catalogue the marketplace reads, the Turnstile login check.
//
// Owner, 2026-10-01, on the deployment template: "3应该留 … 12都给我弄没". These were env vars in
// the compose file; changing one meant editing it and redeploying. Each takes effect on Save.

'use client';

import { useCallback, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { LoadHold } from '@/components/admin/ListPane';
import { SecretInput } from '@/components/atoms/SecretInput';
import {
  draftOf, useInstanceSettings,
  type InstanceSettings, type InstanceSettingsDraft, type InstanceSettingsHook,
} from '@/lib/admin/use-instance-settings';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

// A form row on the page's tracks: name 2, control 5, hint 3. Below `lg` the three stack.
const SUB = 'col-span-full grid grid-cols-subgrid';
const FIELD = `${SUB} items-baseline gap-y-1`;
const NAME = 'col-span-full lg:col-span-2';
const CONTROL = 'col-span-full lg:col-span-5';
const HINT = 'col-span-full lg:col-span-3';

export function InstanceSettingsPanel() {
  const t = useTranslations('adminShell.instanceSettings');
  const hook = useInstanceSettings();
  // Lives here, outside the keyed form: a save remounts the form, and "saved" must survive it.
  const [saved, setSaved] = useState(false);
  return (
    <div className={`${SUB} mb-12`} data-testid="instance-settings">
      <AdminSectionHead className="col-span-full mb-4">{t('title')}</AdminSectionHead>
      <LoadHold status={hook.status} />
      {hook.settings === null ? null : (
        // Keyed by the stored settings: after a save the form starts again from what was stored.
        <SettingsForm
          key={JSON.stringify(hook.settings)} hook={hook} stored={hook.settings}
          saved={saved} setSaved={setSaved}
        />
      )}
    </div>
  );
}

function SettingsForm({ hook, stored, saved, setSaved }: {
  hook: InstanceSettingsHook; stored: InstanceSettings;
  saved: boolean; setSaved: (v: boolean) => void;
}) {
  const t = useTranslations('adminShell.instanceSettings');
  const [draft, setDraft] = useState<InstanceSettingsDraft>(() => draftOf(stored));
  const run = useAction();
  const set = useCallback((k: keyof InstanceSettingsDraft) => (v: string) => {
    setSaved(false);
    setDraft((d) => ({ ...d, [k]: v }));
  }, [setSaved]);
  const onSave = useCallback(
    () => run(async () => { await hook.save(draft); setSaved(true); }, { key: 'instance-settings-save' }),
    [run, hook, draft, setSaved],
  );
  const pending = usePending();
  return (
    <div className={`${SUB} gap-y-6`}>
      <HostsField value={draft.hosts} onChange={set('hosts')} />
      <TextField
        testid="instance-skill-catalogue" label={t('catalogue')} hint={t('catalogueHint')}
        value={draft.catalogue} onChange={set('catalogue')}
      />
      <CaptchaFields draft={draft} set={set} stored={stored} />
      <div className={`${SUB} items-baseline gap-y-2`}>
        <button
          type="button" className="sm-pending sm-btn sm-btn-solid sm-btn-sm col-span-full lg:col-span-2 lg:col-start-3 justify-self-start"
          data-testid="instance-settings-save" {...pending.props(onSave)}
        >
          {t('save')}
        </button>
        {/* Always mounted; only the text changes, so "saved" is announced. */}
        <span role="status" className={`sm-settings-note ${HINT}`} data-testid="instance-settings-saved">{saved ? t('saved') : ''}</span>
      </div>
    </div>
  );
}

function HostsField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminShell.instanceSettings');
  const id = useId();
  return (
    <div className={FIELD}>
      <label htmlFor={id} className={`sm-field-label ${NAME}`}>{t('internalHosts')}</label>
      <textarea
        id={id} aria-describedby={`${id}-hint`}
        data-testid="instance-internal-hosts" value={value} rows={3} spellCheck={false}
        onChange={(e) => onChange(e.target.value)} placeholder="caldav.lan"
        className={`sm-field-input sm-mono ${CONTROL}`}
      />
      <span id={`${id}-hint`} className={`sm-settings-note ${HINT}`}>{t('internalHostsHint')}</span>
    </div>
  );
}

function CaptchaFields({ draft, set, stored }: {
  draft: InstanceSettingsDraft;
  set: (k: keyof InstanceSettingsDraft) => (v: string) => void;
  stored: InstanceSettings;
}) {
  const t = useTranslations('adminShell.instanceSettings');
  const secretId = useId();
  return (
    <div className={`${SUB} gap-y-4`}>
      <span className={`sm-field-label ${NAME}`}>{t('captcha')}</span>
      <span className="sm-settings-note col-span-full lg:col-span-8">{t('captchaHint')}</span>
      <TextField
        testid="instance-captcha-site-key" label={t('siteKey')}
        value={draft.siteKey} onChange={set('siteKey')}
      />
      {/* htmlFor, not a wrapping label: wrapped, the label also held the eye button ("Secret key show"). */}
      <div className={FIELD}>
        <label htmlFor={secretId} className={`sm-field-label ${NAME}`}>{t('secret')}</label>
        <span className={CONTROL}>
          <SecretInput
            id={secretId} testid="instance-captcha-secret" value={draft.secret} onChange={set('secret')}
            className="sm-field-input sm-mono"
          />
        </span>
      </div>
      {stored.captcha_secret_configured ? (
        <span className="sm-settings-note col-span-full lg:col-span-8 lg:col-start-3" data-testid="instance-captcha-secret-stored">
          {t('secretStored')}
        </span>
      ) : null}
    </div>
  );
}

function TextField({ testid, label, hint, value, onChange }: {
  testid: string; label: string; hint?: string; value: string; onChange: (v: string) => void;
}) {
  // The hint sits outside the <label> (inside it, it joined the field's accessible name); the
  // field points at it with aria-describedby (MWG forms).
  const id = useId();
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  return (
    <div className={FIELD}>
      <label htmlFor={id} className={`sm-field-label ${NAME}`}>{label}</label>
      <input
        id={id} aria-describedby={hintId}
        type="text" data-testid={testid} value={value} spellCheck={false}
        onChange={(e) => onChange(e.target.value)} className={`sm-field-input sm-mono ${CONTROL}`}
      />
      {hint === undefined ? null : <span id={hintId} className={`sm-settings-note ${HINT}`}>{hint}</span>}
    </div>
  );
}
