// PublicConversationPolicyPanel —— how codeless (public/byoai) conversations are kept, above the
// conversations table. Public chat is open to anyone, so its records can pile up: the owner can
// stop saving them at all, and/or prune idle ones on a cron. Coded conversations are never
// affected. Defaults: saved, no prune.
//
// One form, one commit: the "keep them at all" checkbox comes first, the prune setting it governs
// comes under it, and one SAVE stores both. Both are checkboxes: the Toggle atom saves at once
// everywhere else, so a Toggle that waited for SAVE gave the owner two rules for one control. While
// the draft differs from what is stored, the status line says "not saved".

'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';

import { useRequiredGate } from '@/components/admin/sections/focus-field';
import {
  usePublicConversationPolicy, type PolicyInput, type PublicConversationPolicy,
} from '@/lib/admin/use-public-conversation-policy';
import { useActionState } from '@/lib/ui/use-action';

export function PublicConversationPolicyPanel() {
  const { data, save } = usePublicConversationPolicy();
  // Keyed on the stored values so the form re-seeds from what the server returned after a save.
  return data === null ? null : (
    <PolicyForm key={`${data.save}|${data.prune_cron}|${data.retention_days}`} data={data} save={save} />
  );
}

interface FormProps {
  data: PublicConversationPolicy;
  save: (next: PolicyInput) => Promise<void>;
}

// The schedule the check runs on when the owner turns deleting on. The owner sets "delete after N
// days"; when the check runs is a detail, kept behind "when it checks" for whoever wants it.
const DEFAULT_CRON = '@daily';

function cronWhenOn(stored: string): string {
  return stored || DEFAULT_CRON;
}

function retention(n: number, stored: number): number {
  return n >= 1 ? n : stored;
}

// toInput —— the draft as the request, or null when deleting is on without a day count of at least
// one (NaN fails too). With deleting off, an unusable day count keeps the stored one.
function toInput(data: PublicConversationPolicy, keep: boolean, cron: string, days: string): PolicyInput | null {
  const n = parseInt(days, 10);
  return cron === '' || n >= 1
    ? { save: keep, prune_cron: cron, retention_days: retention(n, data.retention_days) }
    : null;
}

// DAYS_REASON_ID —— the day count's reason line; the gate lists it in the field's describedby.
const DAYS_REASON_ID = 'conv-prune-days-reason';

interface Draft {
  cron: string;
  setCron: (v: string) => void;
  days: string;
  setDays: (v: string) => void;
  reason: string | null;
}

function PolicyForm({ data, save }: FormProps) {
  const t = useTranslations('adminAccess.conversationPrune');
  const tp = useTranslations('adminAccess.convPolicy');
  // busy —— the save is in flight: the button shows pending (aria-busy, sm-pending); the run key
  // ignores a repeat submit.
  const [run, busy] = useActionState();
  const [keep, setKeep] = useState(data.save);
  const [cron, setCron] = useState(data.prune_cron);
  const [days, setDays] = useState(String(data.retention_days));
  const { missing, gate } = useRequiredGate(DAYS_REASON_ID);
  // MWG forms: the button stays enabled; a bad day count is said beside its field, which takes focus
  // (or, when Enter was pressed in it, is said through the page announcer).
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const input = toInput(data, keep, cron.trim(), days);
    gate(
      [{ key: 'daysInvalid', testid: 'conv-prune-days', value: days, failed: input === null }],
      () => input && void run(() => save(input), { key: 'conv-policy-save', success: t('saved') }),
    );
  };
  return (
    <form
      data-testid="conv-policy-panel"
      onSubmit={onSubmit}
      // Rows under a rule, all from column 3: the name, the keep-or-not switch, the delete-after
      // setting it governs, when it checks, the one save, then what is stored now.
      className="col-span-full grid grid-cols-subgrid gap-y-2 items-baseline border-y border-(--color-rule) py-4 mb-6"
    >
      <span className="col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {tp('heading')}
      </span>
      <KeepRow keep={keep} setKeep={setKeep} />
      <PruneRow data={data} draft={{ cron, setCron, days, setDays, reason: missing && tp(missing.key) }} />
      <span className="col-span-full">
        <button
          type="submit"
          data-testid="conv-prune-save"
          aria-busy={busy || undefined}
          className="sm-hit sm-pending sm-btn sm-btn-solid"
        >
          {t('save')}
        </button>
      </span>
      <PolicyStatus data={data} unsaved={differs(data, keep, cron, days)} />
    </form>
  );
}

// differs —— the draft is not what is stored, so the status line (which says what is stored) gets
// a "not saved" mark.
function differs(data: PublicConversationPolicy, keep: boolean, cron: string, days: string): boolean {
  return [keep !== data.save, cron !== data.prune_cron, days !== String(data.retention_days)].some(Boolean);
}

// KeepRow —— a checkbox, like the delete-after row under it: both wait for the one SAVE. The Toggle
// atom saves at once everywhere else, so it does not belong in this form.
function KeepRow({ keep, setKeep }: { keep: boolean; setKeep: (v: boolean) => void }) {
  const tp = useTranslations('adminAccess.convPolicy');
  const id = useId();
  return (
    // The input sits inside its label, so the whole row (44px on touch) toggles it.
    <span className="col-span-full inline-flex items-center gap-2 mono text-meta text-(--color-muted)">
      <label htmlFor={id} className="sm-hit inline-flex items-center gap-2">
        <input
          id={id} type="checkbox" checked={keep} data-testid="conv-policy-save-toggle"
          onChange={(e) => setKeep(e.target.checked)}
        />
        {tp('keep')}
      </label>
    </span>
  );
}

function PruneRow({ data, draft }: { data: PublicConversationPolicy; draft: Draft }) {
  const tp = useTranslations('adminAccess.convPolicy');
  const ids = { on: useId(), days: useId() };
  const on = draft.cron.trim() !== '';
  return (
    <>
      <span className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-2 mono text-meta text-(--color-muted)">
        <label htmlFor={ids.on} className="sm-hit inline-flex items-center gap-2">
          <input
            id={ids.on} type="checkbox" checked={on} data-testid="conv-prune-on"
            onChange={(e) => draft.setCron(e.target.checked ? cronWhenOn(data.prune_cron) : '')}
          />
          {tp('deleteAfter')}
        </label>
        {/* Enabled even while deleting is off: a disabled field would need its reason shown and
            linked. The gate owns aria-invalid and aria-describedby (it sets both on a bad count). */}
        <input
          id={ids.days} type="number" min={1} inputMode="numeric"
          data-testid="conv-prune-days" value={draft.days} onChange={(e) => draft.setDays(e.target.value)}
          className="sm-field-input sm-mono sm-field-xs sm-field-narrow"
        />
        <label htmlFor={ids.days}>{tp('daysAfter')}</label>
        <DaysError text={draft.reason} />
      </span>
      <CheckSchedule stored={data.prune_cron} cron={draft.cron} setCron={draft.setCron} on={on} />
    </>
  );
}

// The schedules a person picks from. A schedule stored some other way (cron over MCP) is shown as a
// third "custom" choice, so the form shows it and a save keeps it.
const PRESETS: readonly string[] = [DEFAULT_CRON, '@weekly'];
const CRON_KEY: Record<string, string> = { '@daily': 'cronDaily', '@weekly': 'cronWeekly' };

function cronChoices(stored: string): readonly string[] {
  return stored === '' || PRESETS.includes(stored) ? PRESETS : [...PRESETS, stored];
}

// CheckSchedule —— when the check runs, as radio choices (MWG forms: 2–5 exclusive options are
// radios). No `inline-flex` on the summary: that drops its ▸ marker.
function CheckSchedule({ stored, cron, setCron, on }: {
  stored: string; cron: string; setCron: (v: string) => void; on: boolean;
}) {
  const tp = useTranslations('adminAccess.convPolicy');
  const name = useId();
  return (
    <details className="col-span-full mono text-meta text-(--color-faint)">
      <summary id={`${name}-label`} className="sm-hit cursor-pointer hover:text-(--color-ink)"><span className="sm-g-more">{tp('whenChecks')}</span></summary>
      <div
        role="radiogroup" aria-labelledby={`${name}-label`} data-testid="conv-prune-cron"
        className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-2"
      >
        {cronChoices(stored).map((c) => (
          <label key={c} className="sm-hit inline-flex items-center gap-2 cursor-pointer">
            <input
              type="radio" name={name} value={c} checked={cron === c} disabled={!on}
              onChange={() => setCron(c)}
            />
            {tp(CRON_KEY[c] ?? 'cronCustom', { cron: c })}
          </label>
        ))}
      </div>
    </details>
  );
}

// DaysError —— always mounted and not live: the gate moves focus into the day field, which reads it
// once through describedby (or the page announcer says it when the field already had focus).
function DaysError({ text }: { text: string | null }) {
  return (
    <span id={DAYS_REASON_ID} data-testid="conv-prune-days-reason" className="font-serif text-small text-(--color-accent)">
      {text}
    </span>
  );
}

// PolicyStatus —— what is stored now (not the form's draft), in one sentence that matches the two
// controls: not kept at all, kept until you delete them, or deleted after N days. The schedule is
// not said: "after N days" is what the owner set.
type Fate = 'notKept' | 'kept' | 'deleted';
const FATE: Record<string, Fate> = {
  'false|off': 'notKept', 'false|on': 'notKept', 'true|off': 'kept', 'true|on': 'deleted',
};

function fateOf(data: PublicConversationPolicy): string {
  return FATE[`${data.save}|${data.prune_cron === '' ? 'off' : 'on'}`] ?? 'kept';
}

function PolicyStatus({ data, unsaved }: { data: PublicConversationPolicy; unsaved: boolean }) {
  const tp = useTranslations('adminAccess.convPolicy');
  const tc = useTranslations('adminAccess.common');
  const fate = fateOf(data);
  return (
    // Said as what happens to them, not as a switch position: "off" read as if nothing was kept.
    <p data-testid="conv-prune-status" className="col-span-full font-serif text-small text-(--color-muted)">
      {tp(fate, { days: data.retention_days })}{' '}{tp('codedKept')}
      {/* Amber: a pending state, not an error (accent is for errors and the one primary action). */}
      {unsaved ? <span className="mono text-meta text-(--color-amber)">{' '}{tc('notSaved')}</span> : null}
    </p>
  );
}
