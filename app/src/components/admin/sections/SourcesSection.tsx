// SourcesSection —— /admin/sources. The feed sources the job loop pulls from, plus a
// form to register one and a button to remove one.
//
// **F-E-1, in the world where it works**: the "+ board" header buttons were once removed
// because they were dead (no onClick) — registering was MCP-only, so an admin button
// would have been lying. Now the backend has POST/DELETE /job-sources, so the affordance
// comes back, wired: pick a kind, give it a label + config, register. Same shape as
// microsites F-N-1 ("the button must not exist" → "the button must exist and work").
//
// The header count said "N active" — but job_sources has no active/inactive column; it
// was just the row count wearing a status word it doesn't have ([[names-that-lie]]). Now
// it says "N registered".

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { LoadRegion } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { JobsFlow } from '@/components/admin/sections/jobs/JobsFlow';
import { SelectField } from '@/components/atoms/SelectField';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import { sourceStateView, viewDate, viewReason } from '@/lib/admin/source-state';
import { focusOrSay } from '@/lib/ui/announce';
import { useStamp } from '@/lib/ui/use-stamp';
import {
  ADAPTER_KINDS, useAdminSources, pickSourcesBodyState,
  type AdminSourceRow, type AdminSourcesHook,
} from '@/lib/admin/use-admin-sources';
import {
  blankConfig, errId, exampleOf, firstMissing, invalidProps, parseConfig, plain400, settingsRequired,
} from '@/lib/admin/source-register';
import { useAction, useActionState } from '@/lib/ui/use-action';

export function SourcesSection() {
  const t = useTranslations('adminJobs');
  const hook = useAdminSources();
  return (
    <>
      <SectionHeader
        kicker={t('sources.kicker')}
        slug="sources"
        count={hook.loading ? '' : t('sources.titleRegistered', { count: hook.rows.length })}
      />
      <JobsEntry />
      <SourcesOn hook={hook} />
    </>
  );
}

function SourcesOn({ hook }: { hook: AdminSourcesHook }) {
  const t = useTranslations('adminJobs.flow');
  const next = SOURCES_NEXT[String(hook.rows.length > 0)]!;
  return (
    <>
      <JobsFlow step="sources" next={{ text: t(next.text), href: next.href, cta: next.cta && t(next.cta) }} />
      <Intro />
      <Body hook={hook} />
      <RegisterForm hook={hook} />
    </>
  );
}

const SOURCES_NEXT: Record<string, { text: string; href?: string; cta?: string }> = {
  false: { text: 'sourcesNone' },
  true: { text: 'sourcesSome', href: '/admin/listings', cta: 'sourcesCta' },
};

// JobsEntry —— the one sentence that says what job search is. It sits on the first screen of the
// group, which is where the sidebar's "job search" line leads. No on/off switch: nothing stores one.
function JobsEntry() {
  const t = useTranslations('adminJobs.intro');
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-3 items-baseline mb-6" data-testid="jobs-entry">
      <p className="col-span-full lg:col-span-7 font-serif text-lead text-(--color-ink)">{t('what')}</p>
    </div>
  );
}

function Body({ hook }: { hook: AdminSourcesHook }) {
  // One LoadRegion at one position for loading and error: the failure is announced in place.
  const map = {
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={hook.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <SourceTable hook={hook} />,
  } as const;
  return map[pickSourcesBodyState(hook.rows.length, hook.loading, hook.error)];
}

function ErrorBlock({ message }: { message: string }) {
  return (
    <p className="block mono text-meta text-(--color-accent)" data-testid="sources-error">
      {message}
    </p>
  );
}

// Window columns: label 3–6, kind 7–8, last-fetch state 9–11, remove ends on 12.
function SourceTable({ hook }: { hook: AdminSourcesHook }) {
  return (
    <ul className="col-span-full grid grid-cols-subgrid list-none p-0 mb-6" data-testid="sources-list">
      {hook.rows.map((s) => <SourceRow key={s.id} source={s} hook={hook} />)}
    </ul>
  );
}

function SourceRow({ source, hook }: { source: AdminSourceRow; hook: AdminSourcesHook }) {
  return (
    <li
      className="col-span-full grid grid-cols-subgrid gap-y-1 items-baseline border-t border-(--color-rule) py-3"
      data-row="source"data-testid={`source-row-${source.id}`}
    >
      <span className="col-span-full lg:col-span-4 min-w-0 font-serif text-body text-(--color-ink)">{source.label}</span>
      <span className="col-span-full lg:col-span-2 mono text-meta tracking-[0.12em] uppercase text-(--color-muted)">
        {source.kind}
      </span>
      <span className="col-span-full lg:col-span-3 min-w-0"><SourceState source={source} /></span>
      <span className="col-span-full lg:col-span-1 lg:justify-self-end"><RemoveButton source={source} hook={hook} /></span>
    </li>
  );
}

// SourceState —— never tried / last try failed (with reason) / last try succeeded (F-E-18).
function SourceState({ source }: { source: AdminSourceRow }) {
  const t = useTranslations('adminJobs');
  const view = sourceStateView(source);
  const date = useStamp().day(viewDate(view));
  const tone = view.kind === 'failed' ? 'text-(--color-accent)' : 'text-(--color-faint)';
  const line = {
    never: t('sources.stateNever'),
    fetched: t('sources.stateFetched', { date }),
    failed: t('sources.stateFailed', {
      date: date || t('sources.stateUnknownDate'),
      reason: viewReason(view),
    }),
  };
  return (
    <span
      className={`block mono text-meta ${tone}`}
      data-testid={`source-state-${source.id}`}
    >
      {line[view.kind]}
    </span>
  );
}

function RemoveButton({ source, hook }: { source: AdminSourceRow; hook: AdminSourcesHook }) {
  const t = useTranslations('adminJobs');
  const run = useAction();
  // Removing has no trash → it asks in place first.
  return (
    <ConfirmDelete
      label={t('sources.remove')} name={source.label} testId={`source-remove-${source.id}`}
      onConfirm={() => run(() => hook.removeSource(source.id), { success: t('sources.removed') })}
    />
  );
}

// RegisterForm —— pick a kind, label it, fill its settings (one field per setting the board
// takes), register. The settings travel as the JSON the backend expects; the raw JSON stays
// reachable under "advanced". An empty required field is named inline before anything is sent;
// a backend 400 is mapped to a plain sentence and, when it names a field, marks that field too.
function RegisterForm({ hook }: { hook: AdminSourcesHook }) {
  const t = useTranslations('adminJobs');
  const [run, busy] = useActionState();
  const [kind, setKind] = useState(ADAPTER_KINDS[0]!.kind);
  const [label, setLabel] = useState('');
  const [config, setConfig] = useState(() => blankConfig(ADAPTER_KINDS[0]!.kind));
  const [missing, setMissing] = useState<string | null>(null);
  // presses —— counts register presses, so a second press on the same empty field focuses it again.
  const [presses, setPresses] = useState(0);
  useEffect(() => { focusMissing(missing); }, [missing, presses]);
  const onKind = useCallback((k: string) => {
    setKind(k);
    setConfig(blankConfig(k));
    setMissing(null);
  }, []);
  const send = useCallback(async () => {
    try {
      await hook.registerSource(kind, label.trim(), config);
    } catch (e) {
      throw plain400(e, setMissing, t('sources.rejected'));
    }
  }, [hook, kind, label, config, t]);
  const register = useCallback(() => {
    const m = firstMissing(kind, label, config);
    setMissing(m);
    setPresses((n) => n + 1);
    return m === null ? run(send, { key: 'source-register', success: t('sources.registered') }) : undefined;
  }, [run, send, kind, label, config, t]);
  return (
    <section className="col-span-full grid grid-cols-subgrid gap-y-4 border-t border-(--color-ink) pt-4" data-testid="source-register">
      <div className="col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('sources.formHeading')}
      </div>
      <div className="col-span-full grid grid-cols-subgrid gap-y-4">
        <KindPicker value={kind} onChange={onKind} label={t('sources.kindLabel')} />
        <Field label={t('sources.labelLabel')} fieldKey="label" missing={missing}>
          <input
            type="text" value={label} placeholder={t('sources.labelPlaceholder')} required
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            {...invalidProps(missing, 'label')}
            data-testid="source-label" onChange={(e) => setLabel(e.target.value)}
            className="sm-field-input sm-mono"
          />
        </Field>
        <ConfigFields kind={kind} config={config} setConfig={setConfig} missing={missing} />
        <RawConfig config={config} setConfig={setConfig} label={t('sources.configLabel')} />
        {/* The button starts where the controls start: window column 5. */}
        <div className="col-span-full lg:col-start-3 lg:col-span-5">
          <button
            type="button" onClick={register} aria-busy={busy}
            data-testid="source-register-submit"
            className="sm-btn sm-btn-solid sm-btn-sm sm-hit sm-pending"
          >
            {t('sources.register')}
          </button>
        </div>
      </div>
    </section>
  );
}

type SetConfig = (text: string) => void;

// ConfigFields —— one labelled field per setting the board takes ("company" for Greenhouse, tenant /
// wd / site for Workday), each writing its value back into the one config text.
function ConfigFields({ kind, config, setConfig, missing }: {
  kind: string; config: string; setConfig: SetConfig; missing: string | null;
}) {
  const t = useTranslations('adminJobs.sources.configField');
  const example = exampleOf(kind);
  const values = parseConfig(config);
  const set = (key: string, v: string) => setConfig(JSON.stringify({ ...values, [key]: v }));
  const required = settingsRequired(kind);
  return (
    <>
      {Object.keys(example).map((key) => (
        <Field key={key} label={t.has(key) ? t(key) : key} fieldKey={key} missing={missing}>
          <input
            type="text" value={values[key] ?? ''} placeholder={example[key]} required={required}
            {...invalidProps(missing, key)}
            data-testid={`source-config-${key}`} onChange={(e) => set(key, e.target.value)}
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            className="sm-field-input sm-mono"
          />
        </Field>
      ))}
    </>
  );
}

// RawConfig —— the same settings as the JSON the backend stores, for a board setting the fields
// above don't name. Closed by default: the fields are the way in.
function RawConfig({ config, setConfig, label }: { config: string; setConfig: SetConfig; label: string }) {
  const t = useTranslations('adminJobs.sources');
  return (
    <details className="col-span-full lg:col-start-3 lg:col-span-7">
      <summary className="sm-hit cursor-pointer mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
        <span className="sm-g-more">{t('configAdvanced')}</span>
      </summary>
      <label className="mt-2 flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">{label}</span>
        <input
          type="text" value={config} placeholder="{}"
          data-testid="source-config" onChange={(e) => setConfig(e.target.value)}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          className="sm-field-input sm-mono"
        />
      </label>
    </details>
  );
}

function KindPicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <Field label={label}>
      <SelectField value={value} testid="source-kind" mono onChange={(e) => onChange(e.target.value)}>
        {ADAPTER_KINDS.map((a) => <option key={a.kind} value={a.kind}>{a.kind}</option>)}
      </SelectField>
    </Field>
  );
}

function Field({ label, children, fieldKey, missing }: {
  label: string; children: React.ReactNode; fieldKey?: string; missing?: string | null;
}) {
  return (
    <>
      {/* Form row: label on window columns 3–4, control on 5–9. */}
      <label className="col-span-full grid grid-cols-subgrid gap-y-1 items-baseline">
        <span className="col-span-full lg:col-span-2 mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
          {label}
        </span>
        <span className="col-span-full lg:col-span-5 block">{children}</span>
      </label>
      {fieldKey !== undefined && <MissingNote fieldKey={fieldKey} label={label} show={missing === fieldKey} />}
    </>
  );
}

// MissingNote —— the inline reason under the empty field, on the control's column line. Always
// mounted and not live: focus moving into the field reads it once through aria-describedby (or the
// page announcer, when the field already had focus); empty, it takes no room.
function MissingNote({ fieldKey, label, show }: { fieldKey: string; label: string; show: boolean }) {
  const t = useTranslations('adminJobs.sources');
  return (
    <p
      id={errId(fieldKey)} data-testid={`source-missing-${fieldKey}`}
      className="col-span-full lg:col-start-3 lg:col-span-5 -mt-3 mono text-meta text-(--color-accent)"
    >
      {show ? t('missingField', { field: label }) : null}
    </p>
  );
}

// fieldTestid —— the testid of the input a missing-field key names ('label' or a board setting).
function fieldTestid(key: string): string {
  return key === 'label' ? 'source-label' : `source-config-${key}`;
}

// focusMissing —— focus the empty field after the render that set its aria-describedby, so the
// screen reader reads the reason when the field takes focus (MWG accessible-error-announcement).
function focusMissing(missing: string | null): void {
  const el = missing === null ? null : document.querySelector<HTMLElement>(`[data-testid="${fieldTestid(missing)}"]`);
  focusOrSay(el, errId(String(missing)));
}

// mono —— the <mono> tag for t.rich: renders MCP tool names as monospace ink.
const mono = (chunks: React.ReactNode) => (
  <span className="mono text-(--color-ink)">{chunks}</span>
);

function Intro() {
  const t = useTranslations('adminJobs');
  return (
    <p className="block lg:col-span-7 font-serif text-body text-(--color-muted) mb-6" data-testid="sources-intro">
      {t.rich('sources.intro', { mono })}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-empty">
      <div className="sm-smallcaps mb-2">{t('sources.emptyKicker')}</div>
      <div className="sm-empty-title">{t('sources.emptyTitle')}</div>
      <p className="sm-empty-hint font-serif">
        {t.rich('sources.emptyHint', { mono })}
      </p>
    </div>
  );
}
