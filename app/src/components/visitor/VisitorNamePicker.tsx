// VisitorNamePicker —— pops up a modal asking for a name the first time a
// code-mode visitor enters a chat-capable surface. The owner needs to know
// who's who when reading transcripts in /admin/conversations.
//
// The trigger condition / persistence logic all lives in
// lib/visitor/visitor-name.ts; this component is pure rendering.
//
// Design source: docs/design/project/app.js VisitorNamePicker. The
// expected[] prop is a placeholder — the store doesn't currently store the
// code's member list, so candidates aren't rendered yet; enable once the
// server returns them.

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { usePendingCodeStore } from '@standmeet/sdk';
import type { ClosedCode, ClosedReason, CodeIntro } from '@/lib/api/public';
import {
  dismissPicker,
  submitPickerName,
  useAutoSwitch,
  useIssuePendingCode,
  type IssueOutcome,
} from '@/lib/gate/use-issue-pending-code';
import { continueAsPublic, isClosed, useCodeIntroLines, usePickerIntro } from '@/lib/gate/use-code-intro';
import { loadVisitorName, loadVisitorEmail } from '@/lib/visitor/visitor-name';
import { Announcer, focusOrSay } from '@/lib/ui/announce';
import type { AskTier } from '@/lib/visitor/ask-tier';
import { useAskTier } from '@/lib/visitor/use-ask-tier';

// ownerName —— the owner's first name for the picker's sentences ("Nora sees your name…"). Without
// it the picker falls back to the code's handle.
export function VisitorNamePicker({ ownerName = '' }: { ownerName?: string }) {
  // Nothing until the backend has answered about the pending code (see usePickerIntro).
  const intro = usePickerIntro();
  return intro === undefined ? null : <PickerOrNotice intro={intro} ownerName={ownerName} />;
}

function PickerOrNotice({ intro, ownerName }: { intro: CodeIntro | ClosedCode | null; ownerName: string }) {
  return isClosed(intro) ? <ClosedNotice why={intro.closed} ownerName={ownerName} /> : <Modal intro={intro} ownerName={ownerName} />;
}

// ClosedNotice —— the code does not open: say why, and let the visitor go on as a public one. Never
// a silent switch — a visitor who thinks they are on the code would be on another tier and model
// without knowing (sijie.xyz, 2026-10-16). "Revoked" names the owner by first name.
// CLOSED_LINE —— what is still open to this visitor, by who can ask with no code (useAskTier): ask
// on the owner's AI, ask with their own key, or read only.
const CLOSED_LINE: Record<AskTier, 'closedPublic' | 'closedPublicKey' | 'closedPublicCode'> = {
  open: 'closedPublic', key: 'closedPublicKey', code: 'closedPublicCode',
};

function ClosedNotice({ why, ownerName }: { why: ClosedReason; ownerName: string }) {
  const t = useTranslations('visitor.visitorNamePicker');
  const owner = useOwnerWord(null, ownerName);
  const tier = useAskTier();
  return (
    <PickerDialog testid="visitor-code-closed" labelledBy="visitor-code-closed-title" onCancel={continueAsPublic}>
        <div className="sm-visitor-name-head">
          <div className="sm-smallcaps">{t('closedKicker')}</div>
          <h1 id="visitor-code-closed-title" className="sm-visitor-name-h1" data-testid="visitor-code-closed-why">{t(`closed.${why}`, { owner })}</h1>
        </div>
        <div className="sm-visitor-name-body">
          <p className="sm-reading sm-visitor-name-blurb">{t(CLOSED_LINE[tier ?? 'open'])}</p>
          {/* Two ways forward: the one that gets the full conversation back first. */}
          <div className="sm-visitor-name-actions">
            <a href="/gate#request" className="sm-btn sm-btn-solid" data-testid="visitor-code-closed-ask">
              <span className="sm-g-next">{t('closedAsk')}</span>
            </a>
            <button
              type="button" onClick={continueAsPublic}
              className="sm-btn sm-btn-ghost" data-testid="visitor-code-closed-continue"
            >
              {t('closedContinue')}
            </button>
          </div>
        </div>
    </PickerDialog>
  );
}

// PickerDialog —— the picker's one modal shell: a native <dialog> opened with showModal() (MWG W1).
// The browser gives focus containment, an inert page, the top layer and Esc. Esc closes the dialog,
// and its `close` event runs the same way out as the picker's own secondary button; a click on the
// backdrop does nothing, so a stray click never throws the visitor's choice away. `cancel` is not
// prevented: a second Esc without user activation closes it anyway (MWG dialog), and then React
// would think it is still open.
function PickerDialog({ testid, labelledBy, onCancel, children }: {
  testid: string; labelledBy: string; onCancel: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);
  useEffect(() => openModal(ref.current), []);
  return (
    <dialog
      ref={ref}
      className="sm-visitor-name-card sm-rise"
      data-testid={testid}
      aria-labelledby={labelledBy}
      onClose={onCancel}
    >
      {children}
      {/* The dialog's own polite region (the page behind a modal is inert): a reason for a field
          that already has focus is said here (focusOrSay). */}
      <Announcer inDialog />
    </dialog>
  );
}

function openModal(d: HTMLDialogElement | null): void {
  (d !== null && !d.open) && d.showModal();
}

// stay —— Esc while a switch is in flight: there is nothing to cancel; the switch lands on its own.
function stay(): void {
  // nothing to cancel: the switch lands on its own
}

function Modal({ intro: codeIntro, ownerName }: { intro: CodeIntro | null; ownerName: string }) {
  // Initial values load the last-used name + optional email from
  // localStorage (the same person opening it again gets them back
  // automatically).
  const [name, setName] = useState(loadVisitorName);
  const [email, setEmail] = useState(loadVisitorEmail);
  const [full, setFull] = useState(false);
  const code = usePendingCodeStore((s) => s.code);
  const owner = useOwnerWord(codeIntro, ownerName);
  const intro = useCodeIntroLines(codeIntro, owner);
  const { issue, busy } = useIssuePendingCode();
  const onSubmit = () => { void settleOutcome(submitPickerName(name, email, issue), setFull); };
  const onDismiss = () => { void settleOutcome(dismissPicker(issue), setFull); };
  // Switching: already in a session for a DIFFERENT code. Presenting a code must SWITCH the session
  // to it (spec 2026-11-10), not sit on an "access granted" form while the old session stays active.
  // So issue the new code straight away, carrying the same identity (same browser = same person;
  // anonymous if the old session had no name), and land on its page. The picker only prompts for a
  // name for a FIRST code (no session). A closed code never reaches here — PickerOrNotice renders the
  // closed notice instead — and a full code falls through to the capacity state below.
  const switching = useAutoSwitch(code, issue, () => { setFull(true); });
  return switching && !full ? <SwitchingNotice code={code} /> : (
    // Esc = dismiss: for a switch-person modal, cancel keeps the original session; for the
    // first-time modal, it's skip. The backdrop no longer dismisses (no scrim discard).
    <PickerDialog testid="visitor-name-overlay" labelledBy="visitor-name-title" onCancel={onDismiss}>
        <PickerHeader code={code} greeting={intro.greeting} />
        <PickerBody
          name={name} onName={setName} email={email} onEmail={setEmail}
          going={busy} full={full} owner={owner}
          capacityLine={intro.capacity}
          onSubmit={onSubmit}
          onDismiss={onDismiss}
        />
    </PickerDialog>
  );
}

// useOwnerWord —— the owner's name for "{handle} sees your name…": the first name the surface knows,
// else the code's handle; "The owner" only when neither is known.
function useOwnerWord(intro: CodeIntro | null, ownerName: string): string {
  const t = useTranslations('visitor.visitorNamePicker');
  return [ownerName, handleOf(intro)].find(Boolean) ?? t('ownerFallback');
}

function handleOf(intro: CodeIntro | null): string {
  return intro?.handle ?? '';
}

// SwitchingNotice —— the brief state while presenting a code switches an existing session to it. It
// makes no "access granted" claim (the spec: that verdict shows only once the new session is active):
// the page lands on the new code the moment the switch returns.
// A second code: its own face, so the visitor knows which code they are now on and that their name
// carries over (R1). It still makes no "access granted" claim before the new session is active.
function SwitchingNotice({ code }: { code: string | null }) {
  const t = useTranslations('visitor.visitorNamePicker');
  return (
    <PickerDialog testid="visitor-code-switching" labelledBy="visitor-switching-title" onCancel={stay}>
        <div className="sm-visitor-name-head">
          <h1 id="visitor-switching-title" className="sm-visitor-name-h1" data-testid="visitor-switching">
            {t('switching', { code: code ?? '' })}
            <span className="sm-dot" aria-hidden="true">·</span>
            <span className="sm-dot" aria-hidden="true">·</span>
            <span className="sm-dot" aria-hidden="true">·</span>
          </h1>
        </div>
        <div className="sm-visitor-name-body">
          <p className="sm-reading sm-visitor-name-blurb">{t('switchingBody')}</p>
        </div>
    </PickerDialog>
  );
}

// settleOutcome —— the wrap-up for submit/dismiss: 'full' → show the
// full-capacity state. 'ok' already consumed the pending code → the picker
// hides itself automatically; 'error' → busy resets so it can be retried.
async function settleOutcome(
  p: Promise<IssueOutcome>, setFull: (v: boolean) => void,
): Promise<void> {
  handleOutcome(await p, setFull);
}

// handleOutcome —— 'full' → show the capacity state; 'invalid' → the code can't open a chat, so send
// the visitor to the gate (enter a code / request access), a real landing, not a blank picker.
function handleOutcome(outcome: IssueOutcome, setFull: (v: boolean) => void): void {
  (outcome === 'full') && setFull(true);
  (outcome === 'invalid') && gotoGate();
}

function gotoGate(): void {
  (typeof window !== 'undefined') && window.location.assign('/gate');
}

// PickerHeader —— access kicker → the owner-set "what this is" greeting → "What should we call
// you?". The greeting is said here and nowhere else (the chat's welcome is only "Hi, {name}"), so
// dropping it would silence the one line the owner wrote for this code's visitors.
function PickerHeader({ code, greeting }: { code: string | null; greeting: string }) {
  const t = useTranslations('visitor.visitorNamePicker');
  return (
    <div className="sm-visitor-name-head">
      <div className="sm-smallcaps" data-testid="visitor-name-kicker">
        {code ? t('kicker', { code }) : t('kickerNoCode')}
      </div>
      {greeting !== '' && (
        <p className="sm-visitor-name-greeting" data-testid="visitor-name-greeting">{greeting}</p>
      )}
      <h1 id="visitor-name-title" className="sm-visitor-name-h1">{t('whosReading')}</h1>
    </div>
  );
}

interface BodyProps {
  name: string;
  onName: (v: string) => void;
  email: string;
  onEmail: (v: string) => void;
  going: boolean;
  full: boolean;
  owner: string;
  capacityLine: string;
  onSubmit: () => void;
  onDismiss: () => void;
}

function PickerBody(props: BodyProps) {
  return (
    <div className="sm-visitor-name-body">
      {props.full ? <PickerFull owner={props.owner} /> : <PickerPrompt {...props} />}
    </div>
  );
}

// PickerFull —— this code's member cap is reached: they can't get in, so
// explain that clearly + point the visitor to whoever shared the code.
// Code full: what happened (a title), why (the owner set a limit), and two ways forward.
function PickerFull({ owner }: { owner: string }) {
  const t = useTranslations('visitor.visitorNamePicker');
  return (
    <>
      <p className="sm-visitor-name-h1" data-testid="visitor-name-full">{t('full')}</p>
      <p className="sm-reading sm-visitor-name-blurb">{t('fullBody', { handle: owner })}</p>
      <div className="sm-visitor-name-actions">
        <a href="/gate#request" className="sm-btn sm-btn-solid" data-testid="visitor-name-full-ask">
          <span className="sm-g-next">{t('fullAsk')}</span>
        </a>
        <button type="button" onClick={continueAsPublic} className="sm-btn sm-btn-ghost">
          {t('fullRead')}
        </button>
      </div>
    </>
  );
}

function PickerPrompt(props: BodyProps) {
  const t = useTranslations('visitor.visitorNamePicker');
  const check = useNameCheck(props.name, props.going, props.onSubmit);
  return (
    <>
      <p id={NAME_HINT_ID} className="sm-reading sm-visitor-name-blurb">
        {t('prompt', { handle: props.owner })}
      </p>
      <PickerForm {...props} check={check} />
      <NameReason show={check.show} />
      {props.going && <PickerGoing />}
      {/* The shared-code rules matter to few visitors: behind a disclosure, not before the field. */}
      <details className="sm-visitor-name-more">
        <summary className="sm-hit"><span className="sm-g-more">{t('sharedSummary')}</span></summary>
        <p className="sm-reading sm-visitor-name-note" data-testid="visitor-name-capacity">
          {props.capacityLine !== ''
            ? props.capacityLine
            : t('capacityDefault')}{' '}
          {t.rich('capacityNote', { strong: (c) => <strong>{c}</strong> })}
        </p>
      </details>
    </>
  );
}

const NAME_REASON_ID = 'visitor-name-reason';
// The prompt line ("{handle} sees your name …") is the field's hint: always read; the reason after it
// only while it shows.
const NAME_HINT_ID = 'visitor-name-hint';
const NAME_DESCRIBED_BY: Record<string, string> = {
  true: `${NAME_HINT_ID} ${NAME_REASON_ID}`,
  false: NAME_HINT_ID,
};

// useNameCheck —— the submit stays enabled (MWG forms). A press with no name shows the reason under
// the field and moves focus into it; typing a name hides the reason. Focus moves in an effect, after
// the reason is rendered and named by aria-describedby, so a screen reader reads it on focus.
function useNameCheck(name: string, going: boolean, submit: () => void) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [failed, setFailed] = useState(0);
  useEffect(() => { (failed > 0) && focusOrSay(ref.current, NAME_REASON_ID); }, [failed]);
  const empty = name.trim() === '';
  // blocked —— no name yet, or a start already in flight (a second press must not issue twice).
  const blocked = empty || going;
  const press = () => {
    setFailed(empty ? failed + 1 : 0);
    blocked || submit();
  };
  return { ref, show: failed > 0 && empty, press };
}

type NameCheck = ReturnType<typeof useNameCheck>;

// NameReason —— why the press did nothing, under the form row; only while the name is still empty.
// Always mounted and not live: focus moving into the field reads it once through describedby (or
// the dialog's announcer says it, when the field already had focus).
function NameReason({ show }: { show: boolean }) {
  const t = useTranslations('visitor.visitorNamePicker');
  return (
    <p id={NAME_REASON_ID} className="sm-status-line mono text-meta text-(--color-accent)">
      <span data-testid="visitor-name-reason">{show ? t('nameRequired') : null}</span>
    </p>
  );
}

function PickerForm(props: BodyProps & { check: NameCheck }) {
  const t = useTranslations('visitor.visitorNamePicker');
  const { check } = props;
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); check.press(); }}
      className="sm-visitor-name-form"
    >
      <span className="sm-visitor-name-prompt" aria-hidden="true" />
      {/* The dialog's visible question ("Who's reading?") names the field. */}
      <input
        ref={check.ref}
        type="text"
        name="name"
        autoComplete="name"
        aria-labelledby="visitor-name-title"
        aria-invalid={check.show}
        aria-describedby={NAME_DESCRIBED_BY[String(check.show)]}
        value={props.name}
        onChange={(e) => props.onName(e.target.value)}
        placeholder={t('namePlaceholder')}
        autoFocus
        className="sm-visitor-name-input sm-underline-field"
        data-testid="visitor-name-input"
      />
      {/* The email is asked where it is used — when the visitor books a time — not here. */}
      <button
        type="submit"
        className="sm-btn sm-btn-solid"
        data-testid="visitor-name-submit"
      >
        {/* The glyph sits on the words: on the flex sm-btn it took the gap plus its own space. */}
        <span className="sm-g-enter">{t('start')}</span>
      </button>
      <button
        type="button"
        onClick={props.onDismiss}
        className="sm-btn sm-btn-outline"
        data-testid="visitor-name-skip"
      >
        {t('skip')}
      </button>
    </form>
  );
}

function PickerGoing() {
  const t = useTranslations('visitor.visitorNamePicker');
  return (
    <div className="sm-visitor-name-going sm-smallcaps">
      {t('starting')}
      <span className="sm-dot">·</span>
      <span className="sm-dot">·</span>
      <span className="sm-dot">·</span>
    </div>
  );
}
