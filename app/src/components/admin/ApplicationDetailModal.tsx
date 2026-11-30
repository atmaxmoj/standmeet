// ApplicationDetailModal —— the detail popup opened from a card on /admin/applications.
// Left col: timeline + contact + notes; right col: resume snapshot + status segmented.
//
// Design source: docs/design/project/admin.js ApplicationDetailModal.
// status is read-only display (rot-C1: no persistence path, writes only go through MCP
// applications.commit).

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  DETAIL_BLOCK, DETAIL_HEAD, FollowBlock, SentBlock,
} from '@/components/admin/ApplicationDetailBlocks';
import { Chip } from '@/components/admin/atoms/Chip';
import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { ResumePage } from '@/components/admin/resume-page/ResumePage';
import {
  OUTCOMES,
  STATE_LABEL_KEY,
  SUBMISSION_STATES,
  outcomeLabelKey,
  timelineFor,
  type Application,
  type TimelineEvent,
} from '@/lib/admin/applications-model';
import { draftToJobContext, draftToResumeContent } from '@/lib/admin/draft-model';
import { useStamp } from '@/lib/ui/use-stamp';
import type { AdminApplicationRow } from '@/lib/admin/use-admin-applications';
import {
  questionMeta, useApplicationOutcome, type ApplicationOutcome, type OutcomeRow, type TheirQuestion,
} from '@/lib/admin/use-application-outcome';

interface Props {
  app: Application;
  onClose: () => void;
  onSaved: (row: AdminApplicationRow) => void;
}

// status is **read-only** (rot-C1): it reflects how far the submission got, and nothing the owner
// clicks here changes that. The outcome is the owner's to set (roadmap 1.3.d): its chips write
// through the same use case as applications.update_outcome, and the journal shows every change.
export function ApplicationDetailModal({ app, onClose, onSaved }: Props) {
  const t = useTranslations('adminJobs');
  const oc = useApplicationOutcome(app.id, app.outcome, onSaved);
  // A native modal (ModalShell): Esc, focus inside, an inert page, and a stray tap on the scrim no
  // longer closes it. The footer sticks to the bottom of ModalShell's scroller.
  return (
    <ModalShell
      onClose={onClose} kicker={t('detail.kicker', { id: app.id })} title={`${app.role} · ${app.company}`}
      maxWidth={920} testId="application-detail-modal" closeTestId="application-detail-close"
    >
      <ModalBody app={app} state={app.state} notes={app.notes} oc={oc} />
      <WithdrawRow app={app} oc={oc} />
      <ModalFooter app={app} />
    </ModalShell>
  );
}

interface BodyProps {
  app: Application;
  state: string;
  notes: string;
  oc: ApplicationOutcome;
}

function ModalBody(props: BodyProps) {
  return (
    <div className="sm-app-modal-body">
      <LeftCol app={props.app} notes={props.notes} oc={props.oc} />
      <RightCol app={props.app} state={props.state} />
    </div>
  );
}

// BackBlock —— what came back: what they said (the owner sets it), their questions, the timeline.
function BackBlock({ app, oc }: { app: Application; oc: ApplicationOutcome }) {
  const t = useTranslations('adminJobs');
  return (
    <section className={DETAIL_BLOCK}>
      <div className={DETAIL_HEAD}>{t('detail.backHead')}</div>
      <OutcomeBlock oc={oc} />
      <TheirQuestions questions={oc.questions} />
      <Timeline events={timelineFor(app)} journal={oc.journal} />
    </section>
  );
}

// TheirQuestions —— what the recruiter asked and whether the corpus could answer it (roadmap
// 2.1.c). A gap is marked: it is the note to write next.
function TheirQuestions({ questions }: { questions: readonly TheirQuestion[] }) {
  const t = useTranslations('adminJobs');
  return questions.length === 0 ? null : (
    <section className="mt-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">{t('detail.theirQuestions')}</div>
      <ul className="mt-2 space-y-2">
        {questions.map((q) => <QuestionRow key={q.conversation_id + q.asked_at} q={q} />)}
      </ul>
    </section>
  );
}

function QuestionRow({ q }: { q: TheirQuestion }) {
  const t = useTranslations('adminJobs');
  const meta = questionMeta(q, t('detail.gap'));
  return (
    <li data-testid="application-question-row" data-gap={meta.gap}>
      <div className="mono text-meta text-(--color-ink)">{q.question}</div>
      <div className="font-serif text-small text-(--color-muted) line-clamp-3">{q.answer}</div>
      <div className="mono text-meta text-(--color-amber)">{meta.note}</div>
    </li>
  );
}

function LeftCol(
  { app, notes, oc }: { app: Application; notes: string; oc: ApplicationOutcome },
) {
  return (
    <div>
      <SentBlock app={app} />
      <BackBlock app={app} oc={oc} />
      <FollowBlock app={app} />
      <ContactBlock contact={app.contact} />
      <NotesBlock notes={notes} />
    </div>
  );
}

function Timeline({ events, journal }: { events: TimelineEvent[]; journal: readonly OutcomeRow[] }) {
  const t = useTranslations('adminJobs');
  return (
    <section className="mt-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">{t('detail.timeline')}</div>
      <div className="sm-app-timeline">
        <div className="sm-app-timeline-rail" />
        {events.map((e, i) => <TimelineRow key={i} event={e} />)}
        {journal.map((r) => <JournalRow key={r.created_at + r.to_outcome} row={r} />)}
      </div>
    </section>
  );
}

// JournalRow —— one recorded change of the outcome: when, from → to, and the owner's note.
function JournalRow({ row }: { row: OutcomeRow }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <div className="sm-app-timeline-row" data-testid="application-timeline-row">
      <span className="sm-app-timeline-dot is-accent" />
      <div className="mono text-meta tracking-[0.06em] text-(--color-faint)">{stamp.minute(row.created_at)}</div>
      <div className="font-serif text-body mt-1 text-(--color-ink)">
        {/* The → has empty alt text; a screen reader hears the word "to" in its place. */}
        <span className="sm-g-next">{t(outcomeLabelKey(row.from_outcome))}</span>
        <span className="sr-only"> {t('detail.changedTo')}</span> {t(outcomeLabelKey(row.to_outcome))}
      </div>
      <div className="font-serif italic text-small text-(--color-muted)">{row.note}</div>
    </div>
  );
}

function TimelineRow({ event }: { event: TimelineEvent }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <div className="sm-app-timeline-row">
      <span className={`sm-app-timeline-dot is-${event.kind}`} />
      <div className="mono text-meta tracking-[0.06em] text-(--color-faint)">{stamp.minute(event.t)}</div>
      <div className={`font-serif text-body mt-1 ${dotTextCls(event.kind)}`}>
        {t(event.label)}
      </div>
    </div>
  );
}

function dotTextCls(kind: TimelineEvent['kind']): string {
  return kind === 'faint' ? 'text-(--color-faint)' : 'text-(--color-ink)';
}

function ContactBlock({ contact }: { contact: string }) {
  const t = useTranslations('adminJobs');
  return (
    <section className="mt-5 pt-4 border-t border-(--color-rule)">
      <div className="sm-smallcaps">{t('detail.contact')}</div>
      <div className="font-serif text-body mt-1">{contact}</div>
      {/* No "ping in chat" button: there is no channel to start a conversation from here (F-E-13),
          and a greyed-out button for a missing feature is noise. Add it back with its write path. */}
    </section>
  );
}

// NotesBlock —— **read-only**, for the same reason as the status segmented control above:
// nothing in this chain persists notes.
//
// It used to be a plain editable multiline box: owner types a note, closes, reloads, and the
// text is gone — with no save button, no hint, and the backend never receiving a single write
// request (F-E-11). All three layers were empty: the frontend was pure useState, the list
// hardcoded notes to '', and the backend's whole jobs package had zero hits on `notes`.
//
// The design has a slot for this (`docs/design/job-loop.md` schema +
// `applications.update_status`), but that write path isn't built yet. **Until it exists, this
// field must not look like something that saves.** The day it's built, drop readOnly and wire
// the write path — this comment and its guard will remind us both pieces are needed.
function NotesBlock({ notes }: { notes: string }) {
  const t = useTranslations('adminJobs');
  const id = useId();
  return (
    <section className="mt-5 pt-4 border-t border-(--color-rule)">
      <label htmlFor={id} className="sm-smallcaps block">{t('detail.notesHead')}</label>
      <textarea
        id={id} value={notes} rows={3}
        readOnly aria-describedby={`${id}-hint`}
        data-testid="application-detail-notes"
        className="w-full sm-field-input resize-y mt-2"
      />
      <p id={`${id}-hint`} className="sm-field-hint">
        {t('detail.notesReadOnly')}
      </p>
    </section>
  );
}

// SNAPSHOT_SCALE_SMALL / _FULL —— the shrunk archive page in the card, and its "view bigger"
// scale. No new window, no download: the content is already here, zoom is pure presentation.
const SNAPSHOT_SCALE_SMALL = 0.42;
const SNAPSHOT_SCALE_FULL = 0.92;

function RightCol({ app, state }: { app: Application; state: string }) {
  const [full, setFull] = useState(false);
  return (
    <div>
      <ResumeSnapshot app={app} scale={full ? SNAPSHOT_SCALE_FULL : SNAPSHOT_SCALE_SMALL} />
      <SnapshotActions appID={app.id} full={full} onToggle={() => { setFull(!full); }} />
      <StatusBlock state={state} />
    </div>
  );
}

// CHIP_OUTCOMES —— every outcome but 'withdrawn'. Withdrawing also turns off the code printed on
// the résumé, so it goes only through WithdrawRow's confirm, never a one-click chip.
const CHIP_OUTCOMES = OUTCOMES.filter((o) => o !== 'withdrawn');

// OutcomeBlock —— one chip per outcome; the lit one is what is stored (it lights after the write
// comes back, not on the click). A refusal is shown, not swallowed. While a write is in flight the
// pressed chip shows pending (aria-busy, trailing "…") and further clicks are ignored (oc.set).
function OutcomeBlock({ oc }: { oc: ApplicationOutcome }) {
  const t = useTranslations('adminJobs');
  return (
    <section className="mt-4 px-3 py-3 border border-(--color-rule) rounded-[3px] bg-(--color-surface)/50">
      <div className="sm-smallcaps">{t('applications.outcomeHead')}</div>
      <div className="flex flex-wrap gap-2 mt-2" aria-busy={oc.busy}>
        {CHIP_OUTCOMES.map((o) => (
          <Chip
            key={o} active={oc.outcome === o} testid={`application-outcome-set-${o}`}
            busy={oc.pending === o} onClick={() => oc.set(o)}
          >
            {t(outcomeLabelKey(o))}
          </Chip>
        ))}
      </div>
      <p className="mono text-meta text-(--color-accent) mt-1" role="alert">{oc.error}</p>
    </section>
  );
}

// ResumeSnapshot —— **renders the actual thing that was sent**.
//
// This block used to be a heading + a rule + one line of `resumeDelta`, and that field was
// only ever assigned an empty string on the frontend: so "what did I actually send" had no
// answer anywhere in the product (F-E-23). The content was always in the application row (the
// PDF at commit time was rendered from it) — the only thing missing was rendering it. This uses
// the same `ResumePage` component as the composer preview and the real PDF, so what's shown
// here is exactly what went out.
function ResumeSnapshot({ app, scale }: { app: Application; scale: number }) {
  const t = useTranslations('adminJobs');
  return (
    <section>
      <div className="sm-smallcaps">{t('detail.snapshotHead')}</div>
      <div className="mono text-meta text-(--color-muted) tracking-[0.06em] mt-1">
        {t('detail.tailoredFor', { company: app.company, role: app.role })}
      </div>
      <div className="mt-2 overflow-auto" data-testid="application-resume-snapshot">
        <ResumePage
          content={draftToResumeContent(app.resumeContent)}
          job={draftToJobContext(app.resumeContent)}
          qrURL={SNAPSHOT_QR_URL}
          pageIndex={0}
          pageCount={1}
          scale={scale}
        />
      </div>
    </section>
  );
}

// SNAPSHOT_QR_URL —— what's rendered here is the **archive**, not a file to send again. The QR
// on the real PDF points at this application's own access code, and the plaintext code only
// existed once, at commit time. What's shown here is an illustrative placeholder, not a claim
// that it's scannable.
const SNAPSHOT_QR_URL = '';

function SnapshotActions(
  { appID, full, onToggle }: { appID: string; full: boolean; onToggle: () => void },
) {
  const t = useTranslations('adminJobs');
  return (
    <div className="flex flex-wrap items-baseline gap-2 mt-2">
      {/* One toggle: the words stay "view larger"; aria-pressed says whether it is enlarged now. */}
      <button
        type="button" onClick={onToggle} aria-pressed={full}
        data-testid="application-resume-zoom"
        className="sm-btn sm-btn-outline sm-btn-sm"
      >
        {t('detail.viewFull')}
      </button>
      {/* The final PDF isn't stored (the `applications` table has no PDF column), so this
          re-renders it on demand from the stored row: GET /resume.pdf runs the same
          RenderCommittedPDF the agent's applications.resume_pdf runs (下载口子 spec). Cookie-authed
          same-origin GET, so a plain download link works — the composer preview links the same way. */}
      <a
        href={`/api/admin/applications/${appID}/resume.pdf`}
        download={`application-${appID}.pdf`}
        data-testid="application-download-pdf"
        className="sm-btn sm-btn-ghost sm-btn-sm"
      >
        {t('detail.downloadPdf')}
      </a>
    </div>
  );
}

function StatusBlock({ state }: { state: string }) {
  const t = useTranslations('adminJobs');
  return (
    <section className="mt-4 px-3 py-3 border border-(--color-rule) rounded-[3px] bg-(--color-surface)/50">
      <div className="sm-smallcaps">{t('detail.status')}</div>
      <StatusSegmented value={state} />
    </section>
  );
}

// StatusSegmented —— **read-only** segmented control: shows this application's real state, not
// an editable/saveable control (rot-C1: no persistence path). Uses span rather than button —
// something that never persists shouldn't look clickable. It segments the **submission** axis
// (committed -> submitted / failed / withdrawn); the previous version segmented recruiter
// response, and the product can't even read that axis, let alone write to it (F-E-3).
const CURRENT: Record<string, { className: string; 'aria-current'?: 'true' }> = {
  true: { className: 'is-on', 'aria-current': 'true' },
  false: { className: '' },
};
// The current state's words carry a ✓ (sm-g-check, empty alt text): aria-current already says it.
const CHECK_CLASS: Record<string, string> = { true: 'sm-g-check', false: '' };

function StatusSegmented({ value }: { value: string }) {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-seg mt-2" data-testid="application-status">
      {SUBMISSION_STATES.map((s) => (
        <span
          key={s}
          {...CURRENT[String(value === s)]}
          data-testid={`status-${s}`}
        >
          {/* The current state is told in words-and-mark too, not only by the fill (is-on). */}
          <span className={CHECK_CLASS[String(value === s)]}>{t(STATE_LABEL_KEY[s])}</span>
        </span>
      ))}
    </div>
  );
}

// The footer is the meta line only: the header's close is the one close (a second CLOSE here said
// it twice). Withdraw lives in the body (WithdrawRow). The disabled "log update" is gone: nothing
// stores a free-form update (F-E-12).
function ModalFooter({ app }: { app: Application }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <div className="sm-app-modal-foot sticky bottom-0 bg-(--color-paper)">
      <span className="mono text-meta text-(--color-faint) tracking-[0.06em]">
        {t('detail.footMeta', { committedAt: stamp.minute(app.committedAt), method: app.method })}
      </span>
    </div>
  );
}

// WithdrawRow —— withdraw sets the outcome to withdrawn, which also revokes the application's code
// (roadmap 1.4): the recruiter's link stops working and nothing gives it back, so it asks in place
// first. A withdrawn application has nothing left to withdraw.
function WithdrawRow({ app, oc }: { app: Application; oc: ApplicationOutcome }) {
  const t = useTranslations('adminJobs');
  return oc.outcome === 'withdrawn' ? null : (
    <section className="mx-6 mb-6 pt-4 border-t border-(--color-rule) flex flex-wrap items-center justify-between gap-3">
      <p className="font-serif text-small text-(--color-muted)">{t('detail.withdrawHint')}</p>
      <ConfirmDelete
        label={t('detail.withdraw')} name={`${app.role} · ${app.company}`} testId="application-withdraw"
        onConfirm={() => oc.set('withdrawn')}
      />
    </section>
  );
}
