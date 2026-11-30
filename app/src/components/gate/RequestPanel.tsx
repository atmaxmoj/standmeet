// RequestPanel — the gate's "no code? leave a note" two-column layout: explanation
// on the left, form on the right.
// Per the design mockup: collapses by default into a "write a note ↘" button;
// clicking it expands the full form. A successful submit switches to "sent"
// visuals + a personalized thank-you.
//
// Submit goes through hook.submitRequest -> POST /api/v1/access-requests (backend
// writes an audit log). Not a stub — covered by gate-request-access.spec.ts.

'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { useCaptchaSiteKey } from '@/lib/auth/use-captcha-site-key';
import { useChallengeWait, type ChallengeWait } from '@/lib/gate/use-challenge-wait';
import type { AccessRequestInput, GateHook } from '@/lib/gate/use-gate';
import { usePendingSubmit } from '@/lib/ui/use-pending';

type Props = {
  handle: string;
  hook: GateHook;
};

type FormState = { name: string; org: string; email: string; why: string };

const EMPTY: FormState = { name: '', org: '', email: '', why: '' };
const WHY_MIN = 15;

// useOpenOnHash —— every "ask for a code" link points at #request; arriving there opens the form,
// so the visitor clicks once, not twice.
function useOpenOnHash(setOpen: (v: boolean) => void): void {
  useEffect(() => {
    const sync = () => { (window.location.hash === '#request') && setOpen(true); };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [setOpen]);
}

export function RequestPanel({ handle, hook }: Props) {
  const [open, setOpen] = useState(false);
  useOpenOnHash(setOpen);
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  // captchaToken — the ticket issued by the challenge that appears after sending
  // too many requests (F-G-4).
  const [captchaToken, setCaptchaToken] = useState('');

  const setField = useCallback((key: keyof FormState, v: string) => {
    setForm((prev) => ({ ...prev, [key]: v }));
  }, []);
  // wait —— throttled: send stays enabled; a press before the check's ticket sends nothing, says
  // so in the status line and moves focus to the check.
  const wait = useChallengeWait(hook.request.locked, captchaToken);

  const send = useCallback(async () => {
    const input: AccessRequestInput = {
      name: form.name,
      org: form.org,
      email: form.email,
      message: form.why,
      ...(captchaToken === '' ? {} : { captcha_token: captchaToken }),
    };
    const ok = await hook.submitRequest(input);
    setSent(ok);
  }, [form, hook, captchaToken]);
  // usePendingSubmit ignores a repeat press while the request is sent; SEND is never disabled.
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    wait.stop() || await send();
  }, [wait, send]));

  return (
    <section id="request" className="mb-16 pb-12 border-b border-(--color-rule)" data-testid="request-panel">
      <div className="grid grid-cols-1 md:grid-cols-10 gap-x-(--grid-gutter) gap-y-12 [&>*]:min-w-0 [&>*:first-child]:md:col-span-3 [&>*:last-child]:md:col-span-7">
        <RequestHeadline handle={handle} />
        <RequestRight
          handle={handle} open={open} sent={sent} form={form} setField={setField}
          onSubmit={onSubmit} busy={hook.request.busy} onOpen={() => setOpen(true)}
          error={hook.request.error}
          locked={hook.request.locked} wait={wait} onToken={setCaptchaToken}
        />
      </div>
    </section>
  );
}

function RequestHeadline({ handle }: { handle: string }) {
  const t = useTranslations('gate');
  return (
    <div>
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
        {t('common.noCode')}
      </div>
      <h2 className="font-serif text-(--color-ink) text-title font-normal tracking-[-0.015em]">
        {t('request.headline', { handle })}<span className="text-(--color-ink)">.</span>
      </h2>
      <p className="font-serif text-body text-(--color-muted) mt-3">
        {t('request.lede', { handle })}
      </p>
    </div>
  );
}

// This outer div isn't redundant: the button is a direct grid child, and a grid
// item stretches by default — `inline-flex` doesn't stop it, and `sm-btn-outline`'s
// border would get stretched into a big empty box filling the whole cell.
function OpenButton({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('gate.request');
  return (
    <div>
      <button type="button" onClick={onOpen} className="sm-btn sm-btn-outline">
        {t('openButton')}
      </button>
    </div>
  );
}

type RightProps = {
  handle: string;
  open: boolean;
  sent: boolean;
  form: FormState;
  setField: (k: keyof FormState, v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  busy: boolean;
  onOpen: () => void;
  error: string | null;
  locked: boolean;
  wait: ChallengeWait;
  onToken: (t: string) => void;
};

// RequestRight — the right column always has something in it.
//
// While collapsed, this column used to render `null`, with the "write a note"
// button tacked onto the end of the left column's copy — so the page's final
// section ended up as a narrow left column plus roughly 60% blank right column,
// which reads as if the right half failed to load (UX-38).
// The button moved to **the spot where the form will appear**: while collapsed it
// is that column's content, and clicking it grows the form in place.
// The confirmation replaces the form and the send button that had focus, so it takes focus itself
// (focusOnMount): otherwise focus falls to <body> and a screen reader hears nothing.
function RequestRight(p: RightProps) {
  return p.sent
    ? <SentConfirmation name={p.form.name} email={p.form.email} handle={p.handle} focusOnMount />
    : p.open ? <RequestForm {...p} /> : <OpenButton onOpen={p.onOpen} />;
}

function RequestForm(p: RightProps) {
  return (
    <form onSubmit={p.onSubmit} className="rise space-y-5">
      {/* Three fields: name, email, why. Where they work belongs in "why" if it matters. */}
      <NameField value={p.form.name} onChange={(v) => p.setField('name', v)} />
      <EmailField value={p.form.email} onChange={(v) => p.setField('email', v)} />
      <WhyField value={p.form.why} onChange={(v) => p.setField('why', v)} />
      {/* Appears only after being throttled for sending too much: showing the
          challenge before that would run the product's defense against someone
          who just wants to say something. The backend already accepts this
          ticket (`request_guard.go`); this just surfaces that path (F-G-4). */}
      <FloodCaptcha locked={p.locked} onToken={p.onToken} boxRef={p.wait.ref} />
      {/* Send stays enabled: the browser checks required / email / minLength on submit,
          focuses the first field that fails and says why (MWG forms). A throttle still waiting
          for its check's ticket says so on press (useChallengeWait). Only a send in flight
          disables it. A rejection (F-G-6) and the "finish the check" line land in the slot
          beside send (round 19 L8), so no empty block sits between the fields and send. */}
      <FormFooter handle={p.handle} busy={p.busy} error={p.error} pointed={p.wait.pointed} />
    </form>
  );
}

// SlotMsg —— a message shown in the slot beside send, with the testid of its source.
type SlotMsg = { text: string; testid: string } | null;

// useNewest —— the rejection and the "finish the check" line share one slot. Whichever arrived last
// shows; it leaves when its own message clears (the gate's BYOAI slot works the same way).
function useNewest(error: string | null, check: string | null): SlotMsg {
  const [newest, setNewest] = useState<SlotMsg>(null);
  useEffect(() => setNewest((cur) => slotMsg(error, 'request-error', cur)), [error]);
  useEffect(() => setNewest((cur) => slotMsg(check, 'request-finish-check', cur)), [check]);
  return newest;
}

function slotMsg(text: string | null, testid: string, cur: SlotMsg): SlotMsg {
  return text !== null ? { text, testid } : dropOwn(cur, testid);
}

function dropOwn(cur: SlotMsg, testid: string): SlotMsg {
  return cur?.testid === testid ? null : cur;
}

// FloodCaptcha — the human-verification challenge shown when throttled. Both
// conditions are required: this instance actually has captcha configured
// (without a site key it can't render, and it's unneeded), and this submission
// was actually throttled.
function FloodCaptcha(
  { locked, onToken, boxRef }: { locked: boolean; onToken: (t: string) => void; boxRef: CheckRef },
) {
  const captcha = useCaptchaSiteKey();
  return locked && captcha.siteKey !== ''
    ? <FloodCaptchaBox siteKey={captcha.siteKey} onToken={onToken} boxRef={boxRef} />
    : null;
}

type CheckRef = React.RefObject<HTMLDivElement | null>;

// FloodCaptchaBox — just the challenge widget. The explanation comes from the
// backend's rejection message (`RequestError` sits right above it) — same
// reasoning as CodePanel's LockedCaptchaBox: two differently-worded sentences
// saying the same thing would read to the viewer as two separate things.
// tabIndex -1: a send pressed before the ticket moves focus here (useChallengeWait).
function FloodCaptchaBox(
  { siteKey, onToken, boxRef }: { siteKey: string; onToken: (t: string) => void; boxRef: CheckRef },
) {
  return (
    <div ref={boxRef} tabIndex={-1} role="group" aria-describedby={REQUEST_FINISH_ID} data-testid="request-captcha">
      <TurnstileWidget siteKey={siteKey} onToken={onToken} />
    </div>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('gate.common');
  const r = useTranslations('gate.request');
  const id = useId();
  return (
    <RequestField id={id} label={t('yourName')}>
      <TextInput
        id={id} value={value} onChange={onChange} testid="request-name" placeholder={r('namePlaceholder')}
        autoComplete="name"
      />
    </RequestField>
  );
}

function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('gate.request');
  const id = useId();
  return (
    <RequestField id={id} label={t('emailLabel')}>
      <TextInput
        id={id} value={value} onChange={onChange} testid="request-email" placeholder={t('emailPlaceholder')} type="email"
        autoComplete="email"
      />
    </RequestField>
  );
}

function WhyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('gate.request');
  const id = useId();
  const flag = useInvalidFlag();
  return (
    <RequestField id={id} label={t('whyLabel')}>
      <textarea
        id={id}
        name="message"
        required
        minLength={WHY_MIN + 1}
        aria-invalid={flag.bad}
        onInvalid={flag.onInvalid}
        value={value}
        onChange={(e) => { onChange(e.target.value); flag.recheck(e.target); }}
        rows={4}
        data-testid="request-message"
        placeholder={t('whyPlaceholder')}
        className="sm-underline-field w-full bg-transparent border-b border-(--color-muted) py-2 font-serif text-(--color-ink) placeholder:text-(--color-faint) resize-y text-body"
      />
      <CharCount value={value} />
    </RequestField>
  );
}

// "88 of about 200 characters": words, not "88 / ~ 200".
function CharCount({ value }: { value: string }) {
  const t = useTranslations('gate.request');
  return (
    <div className={`mono text-meta tracking-[0.12em] mt-2 ${value.length > WHY_MIN ? 'text-(--color-muted)' : 'text-(--color-faint)'}`}>
      {t('charCount', { count: value.length })}
    </div>
  );
}

function FormFooter({ handle, busy, error, pointed }: {
  handle: string; busy: boolean; error: string | null; pointed: boolean;
}) {
  const t = useTranslations('gate.request');
  const c = useTranslations('gate.common');
  const reason = useNewest(error, pointed ? c('finishCheck') : null);
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
      {/* One slot: the newest message replaces the note; sm-ready-slot keeps two lines on a phone,
          so send (its own row there) does not move (round 15 D4, round 16 F1). A rejection moves no
          focus, so it sits in the always-mounted live part. The "finish the check" line moves focus
          to the check's box, which reads it through aria-describedby, so it sits in a non-live part.
          Each is read once. */}
      <span className="sm-ready-slot mono text-meta tracking-[0.12em] text-(--color-faint)">
        <span role="status"><Said reason={reason} live /></span>
        <span id={REQUEST_FINISH_ID}><Said reason={reason} live={false} /></span>
        <FooterNote show={reason === null} handle={handle} />
      </span>
      <button
        type="submit"
        aria-busy={busy || undefined}
        data-testid="request-submit"
        className="sm-pending sm-btn sm-btn-solid ml-auto"
      >
        {/* Same words while sending (settled rule); aria-busy + sm-pending carry it, never disabled. */}
        <span className="sm-g-enter">{t('send')}</span>
      </button>
    </div>
  );
}

// REQUEST_FINISH_ID —— the slot's non-live part; the check's box lists it in aria-describedby.
const REQUEST_FINISH_ID = 'request-finish-check-line';
// LIVE —— by source: a rejection moves no focus (live); the check line moves focus (not live).
const LIVE: Record<string, boolean> = { 'request-error': true, 'request-finish-check': false };

// Said —— the slot's message, in the part (live or not) its source belongs to.
function Said({ reason, live }: { reason: SlotMsg; live: boolean }) {
  return reason !== null && LIVE[reason.testid] === live
    ? <span className="text-(--color-accent)" data-testid={reason.testid}>{reason.text}</span>
    : null;
}

// FooterNote —— the note a rejection or the check line replaces while it shows.
function FooterNote({ show, handle }: { show: boolean; handle: string }) {
  const t = useTranslations('gate.request');
  return show ? <>{t('footerNote', { handle })}</> : null;
}

// accent — the rich tag for the email in the sent copy.
const accent = (chunks: ReactNode) => <span className="text-(--color-ink)">{chunks}</span>;

// handle —— the owner's name for "{handle} reads these by hand".
// focusOnMount —— the gate's own confirmation replaced the focused form, so it takes focus.
export function SentConfirmation({ name, email, handle = '', focusOnMount }: {
  name: string; email: string; handle?: string; focusOnMount?: boolean;
}) {
  const t = useTranslations('gate.request');
  const first = name.split(' ')[0] || t('anonVisitor');
  const headRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { (focusOnMount === true) && headRef.current?.focus(); }, [focusOnMount]);
  return (
    // Done, calmly: a tick and a settled line (not a red label), then something to do meanwhile.
    <div className="rise border-t border-(--color-acid) pt-4" data-testid="request-sent">
      <div className="flex items-baseline gap-3 mb-3">
        <span aria-hidden="true" className="font-serif text-title text-(--color-acid)">{t('sentMark')}</span>
        <h3 ref={headRef} tabIndex={-1} className="font-serif text-lead text-(--color-ink) font-normal outline-none">{t('sent')}</h3>
      </div>
      <p className="font-serif text-body text-(--color-ink)">
        {t.rich('sentBody', { name: first, email, accent, handle })}
      </p>
      <p className="font-serif text-body text-(--color-muted) mt-4">
        {t('sentTail')}
      </p>
      <Link href="/wiki" className="sm-btn sm-btn-outline mt-6"><span className="sm-g-next">{t('sentRead')}</span></Link>
    </div>
  );
}

// RequestField — every field here is required: the label says so with the word "required" (the one
// mark on the gate: the BYOAI key field and the SDK key panel say it the same way), the control
// with `required`. The space keeps the two words apart in the field's name ("name required").
function RequestField({
  id, label, children,
}: { id: string; label: string; children: React.ReactNode }) {
  const t = useTranslations('gate.byoai');
  return (
    <div>
      <label htmlFor={id} className="block mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
        {label}{' '}
        <span className="lowercase tracking-[0.06em] ml-2">{t('required')}</span>
      </label>
      {children}
    </div>
  );
}

type TextInputProps = {
  id: string;
  value: string;
  onChange: (v: string) => void;
  testid: string;
  placeholder?: string;
  type?: 'text' | 'email';
  autoComplete: 'name' | 'email';
};

// useInvalidFlag —— aria-invalid starts false, not unset: Firefox and Safari read an empty required
// field as invalid from page load otherwise (MWG accessible-error-announcement). The browser's own
// check on submit fires `invalid` and turns it true; the next edit that makes the field valid clears it.
function useInvalidFlag() {
  const [bad, setBad] = useState(false);
  const onInvalid = useCallback(() => setBad(true), []);
  const recheck = useCallback(
    (el: HTMLInputElement | HTMLTextAreaElement) => setBad((b) => b && !el.validity.valid),
    [],
  );
  return { bad, onInvalid, recheck };
}

function TextInput({ id, value, onChange, testid, placeholder, type = 'text', autoComplete }: TextInputProps) {
  const flag = useInvalidFlag();
  return (
    <input
      id={id}
      name={autoComplete}
      type={type}
      required
      aria-invalid={flag.bad}
      onInvalid={flag.onInvalid}
      autoComplete={autoComplete}
      value={value}
      onChange={(e) => { onChange(e.target.value); flag.recheck(e.target); }}
      placeholder={placeholder}
      data-testid={testid}
      className="sm-field-input sm-underline-field"
    />
  );
}
