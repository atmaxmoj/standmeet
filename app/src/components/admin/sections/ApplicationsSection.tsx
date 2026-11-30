// ApplicationsSection —— /admin/applications.
//
// Data comes from a real GET /api/admin/applications fetch; the detail modal still
// runs on the mock applications-model (ApplicationDetailModal currently expects
// timeline / notes / snapshot jsonb fields that aren't on the row — waiting on a
// single-record detail endpoint).

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { LoadRegion } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { JobsFlow, type Next } from '@/components/admin/sections/jobs/JobsFlow';
import { totalLabel } from '@/lib/state/create-paged-store';
import { ApplicationDetailModal } from '@/components/admin/ApplicationDetailModal';
import { toDraftModel } from '@/lib/admin/draft-wire';
import {
  followupLabelKey,
  openedStamp,
  outcomeLabelKey,
  pillToneFor,
  STATE_LABEL_KEY,
  SUBMISSION_STATES,
  submissionLabel,
  type Application,
} from '@/lib/admin/applications-model';
import { listViewKind } from '@/lib/admin/list-view-kind';
import { useStamp } from '@/lib/ui/use-stamp';
import {
  useAdminApplications,
  type AdminApplicationRow,
} from '@/lib/admin/use-admin-applications';

export function ApplicationsSection() {
  const t = useTranslations('adminJobs');
  const hook = useAdminApplications();
  const [opened, setOpened] = useState<Application | null>(null);
  const total = hook.total ?? 0;
  // Count says "N committed", not "N sent": no code marks a row as sent, so
  // the phrase `N sent` would be false on every instance (F-E-3). The server's total — every
  // application, not the loaded page and not the search's matches.
  return (
    <>
      <SectionHeader
        kicker={t('applications.kicker')}
        slug="applications"
        count={totalLabel(hook.total, (count) => t('applications.titleCommitted', { count }))}
      />
      <ApplicationsNext total={total} due={hook.rows.filter((r) => r.followup === 'due').length} />
      <Intro />
      {/* The recruiter calls about a job; the owner types the company or the role. Searched on the
          server, so an application on page 3 is found. */}
      <SearchField value={hook.query} onChange={hook.setQuery} show={total > 0} />
      <ListBody
        rows={hook.rows} total={total} query={hook.query}
        loading={hook.loading} error={hook.error} onOpen={setOpened}
      />
      <LoadMore page={hook.page} testid="applications-load-more" />
      {opened && (
        <ApplicationDetailModal
          app={opened} onClose={() => setOpened(null)}
          onSaved={(row) => hook.page.patch(row.id, () => row)}
        />
      )}
    </>
  );
}

// ApplicationsNext —— step 4, three faces: nothing sent (go send a draft), some need a follow-up
// (they are marked in the list), all quiet (get interview help ready).
type AppsState = 'none' | 'due' | 'quiet';

function appsState(total: number, due: number): AppsState {
  return total === 0 ? 'none' : due > 0 ? 'due' : 'quiet';
}

function ApplicationsNext({ total, due }: { total: number; due: number }) {
  const t = useTranslations('adminJobs.flow');
  const next: Record<AppsState, Next> = {
    none: { text: t('applicationsNone'), href: '/admin/drafts', cta: t('applicationsNoneCta') },
    due: { text: t('applicationsDue', { count: due }) },
    quiet: { text: t('applicationsSome'), href: '/admin/screen-assistant', cta: t('applicationsCta') },
  };
  return <JobsFlow step="applications" next={next[appsState(total, due)]} />;
}

// SearchField —— shown only once there are applications to search. Uses the one shared text input.
function SearchField(
  { value, onChange, show }: { value: string; onChange: (v: string) => void; show: boolean },
) {
  const t = useTranslations('adminJobs');
  // The shared search row: an inline "find" kicker names the box, the hint sits inside it.
  return show ? (
    <div className="lg:col-span-4 mb-6">
      <PickerSearchField
        value={value} onChange={onChange} testid="applications-search"
        placeholder={t('applications.searchPlaceholder')}
      />
    </div>
  ) : null;
}

function Intro() {
  const t = useTranslations('adminJobs');
  return (
    <p className="block lg:col-span-7 font-serif text-body text-(--color-muted) mb-4">
      {t('applications.intro')}
    </p>
  );
}

function ListBody(props: {
  rows: readonly AdminApplicationRow[];
  total: number;
  query: string;
  loading: boolean;
  error: string | null;
  onOpen: (a: Application) => void;
}) {
  // A search that matches nothing is not the same as "no applications yet": when the owner has
  // rows but the query filters them all out, say "no matches", not the create-your-first prompt.
  const kind = noSearchMatch(props.query, props.rows.length, props.total)
    ? 'nomatch'
    : listViewKind(props.loading, props.error, props.rows.length);
  const map = {
    // Loading and error share one LoadRegion at one place, so React keeps the role="status" node
    // and the failure is announced when it replaces the loading line.
    loading: <LoadRegion><Loading /></LoadRegion>,
    error: <LoadRegion><LoadError msg={props.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    nomatch: <NoMatches query={props.query} />,
    list: <List rows={props.rows} onOpen={props.onOpen} />,
  } as const;
  return map[kind];
}

// noSearchMatch —— a non-empty query filtered every row out (but rows exist): show "no matches".
function noSearchMatch(query: string, shown: number, total: number): boolean {
  return query.trim() !== '' && shown === 0 && total > 0;
}

function NoMatches({ query }: { query: string }) {
  const t = useTranslations('adminJobs');
  return (
    <p data-testid="applications-no-matches" className="sm-no-match">
      {t('applications.noMatches', { query })}
    </p>
  );
}

function Loading() {
  const t = useTranslations('adminJobs');
  return (
    <p className="block mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
      {t('applications.loading')}
    </p>
  );
}

function LoadError({ msg }: { msg: string }) {
  return (
    <p
      className="block mono text-meta tracking-[0.14em] uppercase text-(--color-accent)"
      data-testid="applications-error"
    >
      {msg}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-empty">
      <p className="sm-empty-title">{t('applications.emptyTitle')}</p>
      <p className="sm-empty-hint font-serif">
        {t('applications.emptyHint')}
      </p>
    </div>
  );
}

function List({
  rows, onOpen,
}: {
  rows: readonly AdminApplicationRow[];
  onOpen: (a: Application) => void;
}) {
  return (
    <div className="col-span-full grid grid-cols-subgrid" data-testid="applications-list">
      {rows.map((r) => (
        <Row key={r.id} row={r} onOpen={() => onOpen(toDetailApp(r))} />
      ))}
    </div>
  );
}

// toDetailApp —— assembles a detail from the real list row (the notes / contact jsonb
// fields aren't out of the backend yet, so leave them empty — don't fabricate data).
// **The resume content is real**: it's right there on the row (F-E-23).
function toDetailApp(row: AdminApplicationRow): Application {
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    committedAt: row.created_at,
    submittedAt: realDate(row.submitted_at),
    method: 'autofill',
    // Both left as **empty strings** — "absent" is stated once by the render layer
    // (`EmptyMark`), not faked as a dash in the model. Contact used to hardcode `—`
    // here while notes used `notes || '—'` in the view: the same "absent" was said
    // in two layers, in two different fonts — on screen that read as a short dash
    // and a long dash side by side (UX-89).
    contact: '',
    notes: '',
    state: submissionLabel(row.status),
    outcome: row.outcome,
    followup: row.followup,
    resumeContent: toDraftModel({
      id: row.id, company: row.company, role: row.role,
      resume_content: row.resume_content,
    }),
  };
}

const SUB = 'col-span-full grid grid-cols-subgrid';

function Row({
  row, onOpen,
}: { row: AdminApplicationRow; onOpen: () => void }) {
  const detail = toDetailApp(row);
  return (
    // Window columns: company 3–6, role 7–9, the state pills end on 12. Under them the dates run
    // the full width; the footer puts contact on 3–6, notes on 7–10, "open" ending on 12.
    <div
      data-testid={`application-row-${row.id}`}
      className={`${SUB} border-t border-(--color-rule) hover:border-(--color-ink) transition-colors`}
    >
      <button
        type="button" onClick={onOpen}
        className={`sm-hit ${SUB} gap-y-2 items-baseline text-left pt-4 pb-2`}
      >
        <RowHead row={row} />
        <RowMeta row={row} />
      </button>
      <AppCardFooter contact={detail.contact} notes={detail.notes} onOpen={onOpen} name={`${row.company} · ${row.role}`} />
    </div>
  );
}

// ValueCell —— one "label + value" cell. **The empty state is stated by this cell
// itself, and both cells state it identically** (UX-89).
//
// Contact used to hardcode a `—` as data in the model while notes used
// `notes || '—'` in the view — the same "absent" was split across two layers, and
// the two cells used different fonts (mono 11px vs. serif 12px), so the two dashes
// sat side by side at different lengths. Unifying the dash character to mono alone
// isn't enough: inline font size can be unified, but **baseline can't** — a line
// box's baseline position is set by the parent font's metrics, and Newsreader and
// JetBrains Mono don't land on the same line. So when empty, **the whole cell**
// switches to mono; when it has a value, each field uses its proper font (contact
// is data, notes is prose).
function ValueCell({ label, value, full }: { label: string; value: string; full: string }) {
  const empty = value === '';
  return (
    <div className="col-span-full sm:col-span-4 min-w-0">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) mb-1">
        {label}
      </div>
      <div className={`${empty ? 'mono text-meta text-(--color-faint)' : `${full} text-(--color-muted)`} truncate`}>
        {empty ? '—' : value}
      </div>
    </div>
  );
}

function AppCardFooter({ contact, notes, onOpen, name }: { contact: string; notes: string; onOpen: () => void; name: string }) {
  const t = useTranslations('adminJobs');
  return (
    <div className={`${SUB} gap-y-2 items-end pb-4`}>
      <ValueCell label={t('applications.contact')} value={contact} full="mono text-meta" />
      <ValueCell label={t('applications.notes')} value={notes} full="font-serif text-meta" />
      <div className="col-span-full sm:col-span-4 lg:col-span-2 lg:justify-self-end">
        <button
          type="button" onClick={onOpen} aria-label={`${t('applications.open')}: ${name}`}
          className="sm-hit mono text-meta tracking-[0.12em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
        >
          {t('applications.open')}
        </button>
      </div>
    </div>
  );
}

function RowHead({ row }: { row: AdminApplicationRow }) {
  return (
    <>
      <span className="col-span-full lg:col-span-4 font-serif text-lead text-(--color-ink) font-medium">
        {row.company}
      </span>
      <span className="col-span-full lg:col-span-3 font-serif italic text-body text-(--color-muted)">
        · {row.role}
      </span>
      <span className="col-span-full lg:col-span-3 lg:justify-self-end flex flex-wrap items-baseline gap-2">
        <FollowupLabel id={row.id} state={row.followup} />
        <OutcomeLabel id={row.id} wire={row.outcome} />
        <StatusPill id={row.id} wire={row.status} />
      </span>
    </>
  );
}

// FollowupLabel —— a follow-up is due, or the application went cold after two nudges (roadmap
// 3.1.c). Nothing to do says nothing.
function FollowupLabel({ id, state }: { id: string; state: string }) {
  const t = useTranslations('adminJobs');
  const key = followupLabelKey(state);
  return key === '' ? null : (
    <span className="sm-pill is-accent" data-testid={`application-followup-${id}`}>{t(key)}</span>
  );
}

// OutcomeLabel —— what came of it, beside how far the submission got (roadmap 1.3.d).
function OutcomeLabel({ id, wire }: { id: string; wire: string }) {
  const t = useTranslations('adminJobs');
  return (
    <span className="sm-pill" data-testid={`application-outcome-${id}`}>
      {t(outcomeLabelKey(wire))}
    </span>
  );
}

// RowMeta —— the commit moment is real; the submit moment doesn't exist yet today
// (no code writes it). The previous version put `sent —` first: a label asserting
// "sent" paired with a date that doesn't exist.
function RowMeta({ row }: { row: AdminApplicationRow }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <span className="col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-muted) flex items-baseline gap-x-3 gap-y-1 flex-wrap">
      <span>{t('applications.metaCommitted', { date: formatDate(row.created_at, stamp.day) })}</span>
      <SubmittedMeta iso={realDate(row.submitted_at)} day={stamp.day} />
      <OpenedMeta id={row.id} stamp={openedStamp(row.opened_at, stamp.minute)} questions={row.questions} />
    </span>
  );
}

// OpenedMeta —— the recruiter opened it: when first, and how many questions so far (roadmap 1.1.c).
// An unopened application says nothing — no inferred progress.
function OpenedMeta({ id, stamp, questions }: { id: string; stamp: string; questions: number }) {
  const t = useTranslations('adminJobs');
  return stamp === '' ? null : (
    <span className="text-(--color-muted)" data-testid={`application-opened-${id}`}>
      {t('applications.metaOpened', { date: stamp, count: questions })}
    </span>
  );
}

// SubmittedMeta —— only a real submission date is worth a line: "not confirmed" is already the
// row's pill, and saying it twice on one row read as two states.
function SubmittedMeta({ iso, day }: { iso: string; day: (iso: string) => string }) {
  const t = useTranslations('adminJobs');
  return iso === '' ? null : (
    <span>· {t('applications.metaSubmitted', { date: day(iso) })}</span>
  );
}

// realDate —— a NULL timestamptz in pg arrives via Go's zero value as "0001-01-01T…".
// That isn't a date, it's "absent"; an empty string uniformly means "absent".
function realDate(iso: string): string {
  return iso === '' || iso.startsWith('0001') ? '' : iso;
}

function formatDate(iso: string, day: (iso: string) => string): string {
  return realDate(iso) === '' ? '—' : day(iso);
}

// StatusPill —— the same words as the detail's "did it reach them" (one state, one name). An
// unrecognized value still shows as it is.
function StatusPill({ id, wire }: { id: string; wire: string }) {
  const t = useTranslations('adminJobs');
  const raw = submissionLabel(wire);
  const known = SUBMISSION_STATES.find((s) => s === raw);
  return (
    <span className={`sm-pill ${pillToneFor(wire)}`} data-testid={`application-state-${id}`}>
      <span className="sm-dot-mark" />
      {known === undefined ? raw : t(STATE_LABEL_KEY[known])}
    </span>
  );
}
