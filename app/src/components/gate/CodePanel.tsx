// CodePanel — the code + name input row in the gate Hero.
//
// The same code can be handed to multiple people, so the owner tells visitors apart
// by "typed name". A (code, display_name) pair uniquely locates a member; the
// backend's GetOrCreateCodeMember upserts it. The visitor fills both fields before
// submitting; leaving name blank takes the "anonymous" path (the backend actually
// creates a row with is_anonymous=true).
//
// v5 design polish (docs/design/project/gate.js CodeInput):
// - Uppercase-normalize + keep only [A-Z0-9-], max length 32
// - Paste triggers auto-submit (submits 50ms after a paste that looks code-shaped)
// - Wrong code -> shake + keep + select + refocus
// - Three-state copy: "checking…" / "unknown code" / hint

'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { useCaptchaSiteKey } from '@/lib/auth/use-captcha-site-key';
import type { GateHook } from '@/lib/gate/use-gate';
import {
  adoptTyped,
  codeReady,
  handlePasteEvent,
  normalizeCode,
  scheduleAutoSubmit,
  submitCodeAndGo,
} from '@/lib/gate/code-panel-logic';
import { useChallengeWait } from '@/lib/gate/use-challenge-wait';
import { useShakeOnError } from '@/lib/gate/use-shake-on-error';
import { focusOrSay, usePointAt } from '@/lib/ui/announce';
import { usePendingSubmit } from '@/lib/ui/use-pending';

type Props = {
  hook: GateHook;
  handle: string;
};

export function CodePanel({ hook, handle }: Props) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  // captchaToken — the ticket issued by the human-verification challenge that
  // appears after being locked. The backend uses it to unlock (`code_guard.go`);
  // before this ticket exists, that path lives only on the backend — the visitor's
  // screen shows nothing (F-G-3).
  const [captchaToken, setCaptchaToken] = useState('');
  // malformed — ENTER was pressed on something that is not code-shaped. ENTER stays enabled
  // (a disabled submit gives no reason); the reason appears under the field instead.
  const [malformed, setMalformed] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  // Wrong code / network failure -> 0.4s shake -> keep the code, refocus and select it, so a
  // one-letter typo is fixed in place and a fresh code replaces it by typing over (Nielsen 9).
  // Focus moving into the field reads the refusal (its describedby); a field that already had focus
  // (Enter pressed in it, or a paste) gets it through the page announcer.
  const shake = useShakeOnError(hook.code.error, () => {
    focusOrSay(inputRef.current, CODE_STATUS_ID);
    inputRef.current?.select();
  });
  // pointCode —— a press that found no code-shaped value: focus waits for the render that wrote the
  // reason, so the field's description is there when it is read.
  const pointCode = usePointAt(CODE_STATUS_ID);
  // This panel is server-rendered, so both fields are on screen and typable **before**
  // React attaches. Keystrokes that land in that window reach the DOM and nowhere else:
  // there is no listener yet, and React never re-sets a controlled input whose prop did
  // not change. The visitor is then left staring at a field that plainly holds their
  // code above an `enter ↵` that will not enable, and their name -- typed into the same
  // dead form -- would be dropped, logging them anonymous with no sign anything was lost.
  // A recruiter who scans a QR and types the code they were handed is exactly the person
  // fast enough to hit this. So on mount, adopt whatever the fields already hold.
  useEffect(() => {
    setCode((c) => normalizeCode(adoptTyped(c, inputRef.current?.value)));
    setName((n) => adoptTyped(n, nameRef.current?.value));
  }, []);

  // wait —— locked: ENTER stays enabled; a press before the check's ticket sends nothing, says so
  // under the field and moves focus to the check.
  const wait = useChallengeWait(hook.code.locked, captchaToken);
  const submitTyped = useCallback(async () => {
    const trimmed = code.trim();
    const ok = codeReady(trimmed);
    setMalformed(!ok);
    ok ? await submitCodeAndGo(trimmed, name, { router, hook }, captchaToken) : pointCode(inputRef);
  }, [code, name, hook, router, captchaToken, pointCode]);
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    wait.stop() || await submitTyped();
  }, [wait, submitTyped]));

  const onPaste = useCallback((e: React.ClipboardEvent<HTMLInputElement>) => {
    handlePasteEvent(e, (normalized) => {
      setCode(normalized);
      scheduleAutoSubmit(normalized, name, { router, hook });
    });
  }, [name, hook, router]);

  return (
    <section data-testid="code-panel">
      <form onSubmit={onSubmit} className="space-y-3">
        <CodeRow
          code={code}
          setCode={(v) => { setMalformed(false); setCode(normalizeCode(v)); }}
          onPaste={onPaste}
          busy={hook.code.busy}
          shake={shake}
          error={hook.code.error !== null}
          malformed={malformed}
          inputRef={inputRef}
        />
        {/* The error line sits right against the field that caused it. It used to
            sit **below** NameRow, so "TOO MANY INVALID CODES" read as if it were
            rejecting the visitor's name — the eye had to jump back up to connect
            the error to the code input, on the very first screen a visitor sees
            of this product (UX-73). */}
        {/* Blocked has its own face (R1): what happened, why, and the one way forward. It takes the
            error line's place, so the backend's sentence and this one never say it twice. */}
        {/* The code's hint shares this line with the status: one line is always reserved, so
            ENTER does not move when an error appears (round 15 D3/D4). */}
        <CodeSlot hook={hook} malformed={malformed} pointed={wait.pointed} />
        {/* Appears only once locked: showing a human-verification challenge before
            that would make normal visitors run the product's defense for nothing.
            The backend already accepts this ticket (`code_guard.go`); this just
            surfaces that path (F-G-3). */}
        <LockedCaptcha locked={hook.code.locked} onToken={setCaptchaToken} boxRef={wait.ref} />
        <NameRow name={name} setName={setName} inputRef={nameRef} />
        <NameHint handle={handle} />
        {/* ENTER comes after the last field and the check, so Tab and reading order meet every
            input before the submit (MWG forms). */}
        <CodeEnterBtn busy={hook.code.busy} />
      </form>
    </section>
  );
}

// CodeSlot —— the reserved block right under the code field: a one-cell grid (sm-slot) that stacks
// the status over the hint. The hint stays mounted and only turns invisible while the status
// speaks, so the slot is always the taller one's height (at least two lines, for the longest
// refusal) and ENTER never moves. Staying mounted keeps the field's aria-describedby pointing at a
// real element.
function CodeSlot({ hook, malformed, pointed }: { hook: GateHook; malformed: boolean; pointed: boolean }) {
  const speaking = [hook.code.locked, hook.code.error !== null, malformed, pointed].some(Boolean);
  return (
    <div className="sm-slot sm-status-line-2 font-serif text-body">
      <CodeStatus hook={hook} malformed={malformed} pointed={pointed} />
      <CodeHint hidden={speaking} />
    </div>
  );
}

// LockedFace — too many wrong codes from this network: entry is paused. Says it plainly, and names
// the way forward this instance actually has (the challenge below, or waiting / the code's link).
function LockedFace() {
  const t = useTranslations('gate.codePanel');
  const captcha = useCaptchaSiteKey();
  return (
    <div className="border-t border-(--color-accent) pt-3" data-testid="gate-locked">
      <p className="font-serif text-lead text-(--color-ink)">{t('lockedTitle')}</p>
      <p className="font-serif text-body text-(--color-muted) mt-1">
        {captcha.siteKey !== '' ? t('lockedBody') : t('lockedNoCaptcha')}
      </p>
    </div>
  );
}

// LockedCaptcha — the human-verification challenge that appears after being locked.
// Both conditions are required: this instance actually has captcha configured
// (otherwise there's no site key, the widget can't render, and it's unneeded), and
// this visitor is actually locked.
function LockedCaptcha(
  { locked, onToken, boxRef }: { locked: boolean; onToken: (t: string) => void; boxRef: CheckRef },
) {
  const captcha = useCaptchaSiteKey();
  return locked && captcha.siteKey !== ''
    ? <LockedCaptchaBox siteKey={captcha.siteKey} onToken={onToken} boxRef={boxRef} />
    : null;
}

type CheckRef = React.RefObject<HTMLDivElement | null>;

// LockedCaptchaBox — just the challenge widget, no explanation text of its own. The
// explanation comes from **the backend's rejection message** (`HintStatus` sits
// right above it): that message arrives with the rejection itself, and it knows
// whether this instance even offers this path out. Writing another sentence here
// would put two differently-worded sentences on screen saying the same thing, with
// the widget wedged between them.
// tabIndex -1: an ENTER pressed before the ticket moves focus here (useChallengeWait).
function LockedCaptchaBox(
  { siteKey, onToken, boxRef }: { siteKey: string; onToken: (t: string) => void; boxRef: CheckRef },
) {
  return (
    <div ref={boxRef} tabIndex={-1} role="group" aria-describedby={FINISH_CHECK_ID} data-testid="gate-captcha">
      <TurnstileWidget siteKey={siteKey} onToken={onToken} />
    </div>
  );
}

// CODE_STATUS_ID — the status line under the code field; the field names it in aria-describedby.
const CODE_STATUS_ID = 'gate-code-status';
// FINISH_CHECK_ID — the "finish the check first" line; the check's box names it in aria-describedby.
const FINISH_CHECK_ID = 'gate-code-finish-check';
// CODE_LABEL_ID — the visible kicker that names the code field (rendered by the gate's hero).
export const CODE_LABEL_ID = 'gate-code-label';
// The two hint lines under the form: one describes the code field, one the name field.
const CODE_HINT_ID = 'gate-code-hint';
const NAME_HINT_ID = 'gate-name-hint';
// While the status speaks the hint is hidden (the malformed line carries the code's shape), so the
// field lists the status alone: the reason is read once.
const CODE_DESCRIBED_BY: Record<string, string> = {
  true: CODE_STATUS_ID,
  false: CODE_HINT_ID,
};

// CodeStatus — the line right under the code field: the lock face, the backend's rejection, or why
// ENTER did nothing. Not a live region: every one of these moves focus (into the code field, which
// lists this line in aria-describedby, or to the check's box, which lists the finish line), and a
// field that already had focus gets it through the page announcer (focusOrSay). Read once.
function CodeStatus({ hook, malformed, pointed }: { hook: GateHook; malformed: boolean; pointed: boolean }) {
  return (
    <div id={CODE_STATUS_ID}>
      {hook.code.locked
        ? <LockedFace />
        : <HintStatus error={hook.code.error} />}
      <MalformedLine show={malformed && !hook.code.locked} />
      <FinishCheckLine show={pointed} />
    </div>
  );
}

// FinishCheckLine —— why ENTER did nothing while locked: the check below has not given its ticket.
// Always mounted (the box's aria-describedby points at it).
function FinishCheckLine({ show }: { show: boolean }) {
  const t = useTranslations('gate.common');
  return (
    <p id={FINISH_CHECK_ID} className="empty:hidden font-serif text-body text-(--color-accent) mt-1">
      {show ? <span data-testid="gate-finish-check">{t('finishCheck')}</span> : null}
    </p>
  );
}

// MalformedLine — why ENTER did nothing: the field does not hold a code yet. Its copy is short so it
// fits the slot's two reserved lines at 320px (T5: ENTER does not move).
function MalformedLine({ show }: { show: boolean }) {
  const t = useTranslations('gate.codePanel');
  return show ? (
    <p className="font-serif text-body text-(--color-accent) first-letter:uppercase" data-testid="gate-code-malformed">
      {t.rich('malformed', { sample })}
    </p>
  ) : null;
}

function CodeRow(props: {
  code: string;
  setCode: (v: string) => void;
  onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => void;
  busy: boolean;
  shake: boolean;
  error: boolean;
  malformed: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className={`flex items-baseline gap-3 ${props.shake ? 'shake' : ''}`}>
      <CodeInput {...props} />
    </div>
  );
}

function CodeInput(props: {
  code: string;
  setCode: (v: string) => void;
  onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => void;
  busy: boolean;
  error: boolean;
  malformed: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations('gate.codePanel');
  const invalid = props.error || props.malformed;
  return (
    <input
      ref={props.inputRef}
      type="text"
      inputMode="text"
      value={props.code}
      onChange={(e) => props.setCode(e.target.value)}
      onPaste={props.onPaste}
      placeholder={t('codePlaceholder')}
      // readOnly, not disabled, while the check runs: a disabled field drops focus to <body>.
      readOnly={props.busy}
      autoComplete="one-time-code"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      // Named by the visible "have a code?" kicker above it (gate-client HeroBody), not a copy of it.
      aria-labelledby={CODE_LABEL_ID}
      aria-invalid={invalid}
      // The hint ("a code looks like …"), or the status line instead while it says why the code failed.
      aria-describedby={CODE_DESCRIBED_BY[String(invalid)]}
      data-testid="gate-code"
      className={inputCls(invalid)}
    />
  );
}

// sm-underline-field (grid-public.css): focus is a 2px ink underline, never the error colour.
function inputCls(error: boolean): string {
  const base = 'sm-underline-field flex-1 min-w-0 bg-transparent mono uppercase text-title tracking-[0.08em] py-3 border-b-[1.5px] transition-colors';
  // Wrong code: the field stays at full contrast; only the rule under it turns red.
  return error
    ? `${base} text-(--color-ink) border-(--color-accent) placeholder:text-(--color-muted)`
    : `${base} text-(--color-ink) border-(--color-ink) placeholder:text-(--color-faint)`;
}

// ENTER is the one primary action on the gate: full ink and enabled whatever the field holds.
// A malformed code, or a lock still waiting for the check's ticket, gets a reason under the field
// on submit. It is never disabled: while its own check runs, the form's usePendingSubmit ignores a
// repeat press and focus stays on the button.
// Its words stay "enter" while the check runs (settled rule): aria-busy + sm-pending carry the state.
function CodeEnterBtn({ busy }: { busy: boolean }) {
  return (
    <button
      type="submit"
      aria-busy={busy || undefined}
      data-testid="gate-code-submit"
      className="sm-pending sm-hit mono text-meta tracking-[0.16em] uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3 hover:bg-(--color-accent) transition-colors shrink-0"
    >
      <CodeEnterLabel />
    </button>
  );
}

function CodeEnterLabel() {
  const t = useTranslations('gate.codePanel');
  return <span className="sm-g-enter">{t('enter')}</span>;
}

function NameRow({ name, setName, inputRef }: {
  name: string;
  setName: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations('gate.common');
  const p = useTranslations('gate.codePanel');
  const id = useId();
  // The label holds the name only; the wrapper draws the underline round label and field.
  return (
    <div className="sm-underline-wrap flex items-baseline gap-3 py-2 border-b border-(--color-muted)">
      <label htmlFor={id} className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) shrink-0">
        {t('yourName')}
      </label>
      <input
        id={id}
        ref={inputRef}
        type="text"
        value={name}
        aria-describedby={NAME_HINT_ID}
        onChange={(e) => setName(e.target.value)}
        placeholder={p('namePlaceholder')}
        data-testid="gate-visitor-name"
        spellCheck={false}
        autoComplete="off"
        className="sm-underline-bare flex-1 bg-transparent font-serif text-body text-(--color-ink) placeholder:text-(--color-faint) min-w-0"
      />
    </div>
  );
}

// sample — the rich tag for the example code "OAEN-3K2" in the hint.
const sample = (chunks: ReactNode) => <span className="text-(--color-muted)">{chunks}</span>;

// CodeHint / NameHint —— each field's hint directly under its field, before ENTER; the fields
// name them in aria-describedby.
// The code hint is never unmounted: `invisible` (visibility: hidden) keeps its height in the slot.
const CODE_HINT_CLS: Record<string, string> = {
  true: 'invisible mono text-meta tracking-[0.12em] text-(--color-faint)',
  false: 'mono text-meta tracking-[0.12em] text-(--color-faint)',
};

function CodeHint({ hidden }: { hidden: boolean }) {
  const t = useTranslations('gate.codePanel');
  return (
    <p id={CODE_HINT_ID} className={CODE_HINT_CLS[String(hidden)]}>
      {t.rich('hint', { sample })}
    </p>
  );
}

function NameHint({ handle }: { handle: string }) {
  const t = useTranslations('gate.codePanel');
  return (
    <p id={NAME_HINT_ID} className="mono text-meta tracking-[0.12em] text-(--color-faint)">
      {t('nameHint', { handle })}
    </p>
  );
}

// HintStatus — says whatever the backend said. The previous version took a boolean
// here, so it **structurally couldn't** distinguish "this code doesn't exist" (401)
// from "this code is full" (403, with a message for the visitor riding in the
// envelope) — that's not a branch that was written wrong, it's information that
// never survived the type (F-A-23).
// "checking…" is not here: busy text in a live region is announced as if it were a result. The
// ENTER button carries aria-busy (and sm-pending's alt-less "…") while the check runs.
function HintStatus({ error }: { error: string | null }) {
  // A wrong code is read as a sentence, not shouted in capitals: it is the one line the visitor
  // must act on (fix a typo, or ask for a new code).
  return error !== null ? (
    <p className="font-serif text-body text-(--color-accent) first-letter:uppercase" data-testid="gate-error">{error}</p>
  ) : null;
}
