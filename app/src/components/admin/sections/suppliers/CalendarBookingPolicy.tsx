// CalendarBookingPolicy — bottom half of the GCal card: owner sets "when can I be booked".
// working hours / min lead / buffer / timezone / weekdays, each field saves on change.
//
// Split out of `CalendarSupplierPanel`: that card's top half is about **whether it's
// connected** (credentials, authorize, disconnect); this half is about **what rules apply
// once it's connected** — two different things that just happen to share one card.
//
// Visually it keeps the card's language (mono kicker + a column of fields), no new style.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  toggledWeekdays, type useGCal, type BookingPolicy, type WeekdayT,
} from '@/lib/admin/use-gcal';
import { SelectField } from '@/components/atoms/SelectField';
import { timezoneOptions, detectedTimezone } from '@/lib/admin/timezones';
import { useReportError } from '@/lib/ui/use-report-error';

const ALL_WEEKDAYS: readonly WeekdayT[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function PolicyEditor({ hook }: { hook: ReturnType<typeof useGCal> }) {
  const p = hook.policy;
  return p === null ? null : <PolicyEditorBody policy={p} hook={hook} />;
}

function PolicyEditorBody({
  policy, hook,
}: { policy: BookingPolicy; hook: ReturnType<typeof useGCal> }) {
  // No heading of its own: the panel's "when people can book" already names these rules.
  return (
    <div className="sg-panel sg-rule">
      <PolicyHoursRow policy={policy} hook={hook} />
      <PolicyLeadBufferRow policy={policy} hook={hook} />
      <PolicyTimezoneRow policy={policy} hook={hook} />
      <PolicyWeekdaysRow policy={policy} hook={hook} />
    </div>
  );
}

function PolicyHoursRow({
  policy, hook,
}: { policy: BookingPolicy; hook: ReturnType<typeof useGCal> }) {
  const report = useReportError();
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <div className="sg-row">
      <PolicyInput
        label={t('hoursStart')}
        testid="gcal-hours-start"
        kind="time"
        value={policy.working_hours_start}
        onBlur={(v) => { void hook.savePolicy({ working_hours_start: v }).catch(report); }}
      />
      <PolicyInput
        label={t('hoursEnd')}
        testid="gcal-hours-end"
        kind="time"
        value={policy.working_hours_end}
        onBlur={(v) => { void hook.savePolicy({ working_hours_end: v }).catch(report); }}
      />
    </div>
  );
}

function PolicyLeadBufferRow({
  policy, hook,
}: { policy: BookingPolicy; hook: ReturnType<typeof useGCal> }) {
  const report = useReportError();
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <div className="sg-row">
      <PolicyInput
        label={t('leadDays')}
        testid="gcal-lead-days"
        kind="count"
        value={String(policy.min_lead_days)}
        onBlur={(v) => { void hook.savePolicy({ min_lead_days: positiveIntOr(v, 2) }).catch(report); }}
      />
      <PolicyInput
        label={t('bufferMin')}
        testid="gcal-buffer-min"
        kind="count"
        value={String(policy.buffer_min)}
        onBlur={(v) => { void hook.savePolicy({ buffer_min: parseInt(v, 10) || 0 }).catch(report); }}
      />
    </div>
  );
}

// positiveIntOr — min_lead_days only accepts a positive integer (>=1); empty / 0 / negative /
// non-numeric falls back to `fallback`. Staying positive keeps bookings in the future and
// rules out past slots.
function positiveIntOr(v: string, fallback: number): number {
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

// PolicyTimezoneRow — this control **must** display the value actually stored in the DB.
//
// The previous version showed the browser's own timezone when nothing was stored (UX-11:
// dodging option[0]'s "-11:00 American Samoa"). Dodging that was right, but nobody caught the
// cost: the screen read America/Toronto while the DB held an empty string, and `book.go` reads
// an empty string as **UTC** — the owner's 09:00-18:00 gets judged in UTC, and a visitor's
// first offered slot lands at 05:18 Toronto time (F-B-5 star). A control that displays
// "already configured" gives nobody a reason to click it.
//
// Now: empty shows as empty, with the **consequence of empty** written right next to it
// (times are computed in UTC), and the detected timezone is offered as a suggestion on the
// side — that information was good all along, it just belongs in a hint, not in a value
// pretending to have been saved.
function PolicyTimezoneRow({
  policy, hook,
}: { policy: BookingPolicy; hook: ReturnType<typeof useGCal> }) {
  const report = useReportError();
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <div className="sg-row">
      <label className="sg-5 flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
          {t('timezone')}
        </span>
        <SelectField
          testid="gcal-timezone"
          value={policy.timezone}
          onChange={(e) => { void hook.savePolicy({ timezone: e.target.value }).catch(report); }}
          className="w-full"
          mono
        >
          {policy.timezone === '' && <option value="">{t('timezoneUnsetOption')}</option>}
          {timezoneOptions(policy.timezone).map((tz) => (
            <option key={tz.value} value={tz.value}>{tz.label}</option>
          ))}
        </SelectField>
      </label>
      {policy.timezone === '' && <TimezoneUnsetHint />}
    </div>
  );
}

function TimezoneUnsetHint() {
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <p
      className="sg-5 mono text-meta text-(--color-muted)"
      data-testid="gcal-timezone-unset"
    >
      {t('timezoneUnsetHint', { detected: detectedTimezone() })}
    </p>
  );
}

// KEYBOARD —— hours are a clock time (the native time field, HH:MM); lead days and buffer minutes are
// whole numbers (the number pad).
const KEYBOARD = {
  time: { type: 'time', inputMode: undefined },
  count: { type: 'text', inputMode: 'numeric' },
} satisfies Record<string, { type: string; inputMode: 'numeric' | undefined }>;

function PolicyInput({
  label, testid, value, placeholder, onBlur, kind,
}: {
  label: string;
  testid: string;
  value: string;
  placeholder?: string;
  onBlur: (v: string) => void;
  kind: keyof typeof KEYBOARD;
}) {
  const [local, setLocal] = useState(value);
  return (
    <label className="sg-5 flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {label}
      </span>
      <input
        {...KEYBOARD[kind]}
        data-testid={testid}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => { local !== value && onBlur(local); }}
        placeholder={placeholder}
        className="sm-field-input sm-mono"
      />
    </label>
  );
}

function PolicyWeekdaysRow({
  policy, hook,
}: { policy: BookingPolicy; hook: ReturnType<typeof useGCal> }) {
  const report = useReportError();
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <div className="sg-row">
      <span className="sg-label">
        {t('weekdays')}
      </span>
      {/* Seven days, one track each, after the label's two. */}
      <div className="sg-8 grid grid-cols-subgrid gap-y-2 sm-weekdays" data-testid="gcal-weekdays-picker">
        {ALL_WEEKDAYS.map((d) => (
          <WeekdayToggle
            key={d}
            day={d}
            selected={policy.allowed_weekdays.includes(d)}
            onToggle={() => {
              const next = toggledWeekdays(policy.allowed_weekdays, d);
              void hook.savePolicy({ allowed_weekdays: next }).catch(report);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function WeekdayToggle({
  day, selected, onToggle,
}: { day: WeekdayT; selected: boolean; onToggle: () => void }) {
  // Selected is not colour alone: it is also bold and underlined, and aria-pressed names it.
  const cls = selected
    ? 'border-(--color-accent) text-(--color-accent) font-bold underline underline-offset-4'
    : 'border-(--color-rule) text-(--color-muted) hover:border-(--color-ink)';
  return (
    <button
      type="button"
      data-testid={`gcal-weekday-${day}`}
      aria-pressed={selected}
      onClick={onToggle}
      className={`sm-hit justify-self-start mono text-meta tracking-[0.10em] uppercase px-2 py-1 border ${cls} rounded-sm bg-transparent`}
    >
      {day}
    </button>
  );
}
