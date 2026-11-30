// SetupForm — first-run claim. The form keeps its four internal steps (useSetupForm owns them); the
// owner sees two: "about you" (name, how to introduce you, sign-in) and "your AI" (choose, key, check).
// The address is the one they opened this on, so it is shown, not asked. The short name in admin
// links is behind a disclosure. All business logic lives in useSetupForm; this file is layout + copy.
//
// Design source: scratchpad/design/project/OwnerSetup (2026-11-24 wireframe).

'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

import { SecretInput } from '@/components/atoms/SecretInput';
import { Field } from '@/components/auth/Field';
import { ProviderChoice, ProviderKeyField, ProviderModelField } from '@/components/auth/SetupProviderFields';

import {
  handleSetupSubmit,
  MIN_PASSWORD,
  useSetupForm,
  type SetupError,
  type SetupFormHook,
} from '@/lib/auth/use-setup-form';
import { Announcer, focusOrSay } from '@/lib/ui/announce';
import { usePendingSubmit } from '@/lib/ui/use-pending';

type Props = { setupToken: string };
type Step = 1 | 2 | 3 | 4;

// Internal step → the stage the owner sees and the heading that says what this step is. The review
// reviews everything, so it is its own stage ("check"), not the AI stage's second screen. The stage
// bar is the one progress indicator: a second "screen N of 4" counter disagreed with its 3 stages.
type Stage = 1 | 2 | 3;
const STAGE: Record<Step, Stage> = { 1: 1, 2: 1, 3: 2, 4: 3 };
const HEADING: Record<Step, 'heading1' | 'headingSignIn' | 'heading2' | 'headingCheck'> = {
  1: 'heading1', 2: 'headingSignIn', 3: 'heading2', 4: 'headingCheck',
};

export function SetupForm({ setupToken }: Props) {
  const router = useRouter();
  const form = useSetupForm(setupToken);

  // usePendingSubmit ignores a repeat press while a step runs; no button is disabled while busy.
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    await handleSetupSubmit(form, router.push.bind(router));
    // A step that did not advance moves focus to the field its error is about. The move waits one
    // task, so the error render (aria-describedby, the opened handle disclosure) lands first. A field
    // that already had focus (Enter pressed in it) gets the error through the page announcer.
    const key = badCheck(form)?.key;
    setTimeout(() => focusOrSay(document.getElementById(`setup-${key}`), ERROR_ID), 0);
  }, [form, router]));

  return (
    <section className="rise flex flex-col gap-8">
      <SetupHeader step={form.step} />
      <form onSubmit={onSubmit} className="flex flex-col gap-6 sm-w-5">
        <StepBody form={form} />
        <FormError message={form.error} onField={shownBadKey(form) !== undefined} />
        <SetupNav form={form} />
      </form>
      <Announcer />
    </section>
  );
}

// useStepFocus —— a step change (next, back, change, skip) unmounts the pressed button's screen:
// focus moves to the new step's heading, never to <body> (MWG forms: multi-page forms). Not on the
// first render: opening the page does not move focus.
function useStepFocus(step: Step) {
  const ref = useRef<HTMLHeadingElement>(null);
  const prev = useRef(step);
  useEffect(() => {
    prev.current === step || ref.current?.focus();
    prev.current = step;
  }, [step]);
  return ref;
}

function SetupHeader({ step }: { step: Step }) {
  const t = useTranslations('auth.setup.design');
  const heading = useStepFocus(step);
  return (
    <div className="flex flex-col gap-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)" data-testid={`setup-substep-${STAGE[step]}`}>
        {t('stageOf')}
      </div>
      <h1 ref={heading} tabIndex={-1} className="font-serif text-(--color-ink) text-display font-normal tracking-[-0.01em] text-balance">
        {t(HEADING[step])}
      </h1>
      <StageBar step={step} />
    </div>
  );
}

function StageBar({ step }: { step: Step }) {
  return (
    // Whole tracks: 2 + 2 + 2 of the phone's six columns; 2 + 2 + 1 of the form's five window columns.
    <ol className="grid grid-cols-3 sm:grid-cols-5 gap-(--grid-gutter) sm-w-5 list-none p-0 m-0">
      <StageItem n={1} step={step} />
      <StageItem n={2} step={step} />
      <StageItem n={3} step={step} />
    </ol>
  );
}

const STAGE_TONE: Record<string, string> = {
  true: 'border-(--color-accent) text-(--color-ink)',
  false: 'border-(--color-rule) text-(--color-faint)',
};
const STAGE_LABEL = { 1: 'stage1', 2: 'stage2', 3: 'stage3' } as const;
const STAGE_SPAN = { 1: 'sm:col-span-2', 2: 'sm:col-span-2', 3: 'sm:col-span-1' } as const;

function StageItem({ n, step }: { n: Stage; step: Step }) {
  const t = useTranslations('auth.setup.design');
  const current = STAGE[step] === n;
  return (
    <li
      aria-current={current ? 'step' : undefined}
      className={`border-t-2 pt-2 mono text-meta tracking-[0.08em] ${STAGE_SPAN[n]} ${STAGE_TONE[String(n <= STAGE[step])]}`}
    >
      {n} · {t(STAGE_LABEL[n])}<StagePart n={n} step={step} />
    </li>
  );
}

// Stage 1 spans two screens ("you", then "sign-in"); its label says which one of the two is open.
const STAGE1_PART: Record<Step, number> = { 1: 1, 2: 2, 3: 0, 4: 0 };

function StagePart({ n, step }: { n: Stage; step: Step }) {
  const t = useTranslations('auth.setup.design');
  const part = n === 1 ? STAGE1_PART[step] : 0;
  // A real space before it, so the line can break there and never inside "sign-in" (its hyphen is
  // U+2011 in the copy); nowrap keeps the bracket whole ("(1" / "of 2)").
  return part ? <>{' '}<span className="whitespace-nowrap">{t('stagePart', { part })}</span></> : null;
}

// Which field a step's error is about. ponytail: mirrors validateStepAdvance's rules in
// use-setup-form (the password floor is its MIN_PASSWORD); returning the field key from that hook
// removes the copy.
type FieldKey = 'full' | 'handle' | 'email' | 'password' | 'passwordConfirm' | 'aiKey';
const BAD_CHECKS: readonly { step: Step; key: FieldKey; bad: (f: SetupFormHook['form']) => boolean }[] = [
  { step: 1, key: 'full', bad: (f) => f.full.trim() === '' },
  { step: 1, key: 'handle', bad: (f) => f.handle === '' },
  { step: 2, key: 'email', bad: (f) => f.email.trim() === '' },
  { step: 2, key: 'password', bad: (f) => f.password.length < MIN_PASSWORD },
  { step: 2, key: 'passwordConfirm', bad: (f) => f.password !== f.passwordConfirm },
  { step: 3, key: 'aiKey', bad: (f) => f.aiKey.trim() !== '' && f.aiKey.trim().length < 8 },
];

function badCheck(form: SetupFormHook) {
  return BAD_CHECKS.find((c) => c.step === form.step && c.bad(form.form));
}

const ERROR_ID = 'setup-error';
type Flag = { invalid: boolean; describedBy?: string };
const BAD_FLAG: Flag = { invalid: true, describedBy: ERROR_ID };
const NO_FLAG: Flag = { invalid: false };

// ariaFlag — the same flag as plain-input attributes.
function ariaFlag(f: Flag): { 'aria-invalid': boolean; 'aria-describedby'?: string } {
  return { 'aria-invalid': f.invalid, 'aria-describedby': f.describedBy };
}

// flagFor — aria-invalid + the error line, on the one field the shown error is about.
function flagFor(form: SetupFormHook, key: FieldKey): Flag {
  return shownBadKey(form) === key ? BAD_FLAG : NO_FLAG;
}

// withHint —— the flag with the field's hint listed first in aria-describedby, the error after it.
const PASSWORD_HINT_ID = 'setup-password-hint';
const HANDLE_HINT_ID = 'setup-handle-hint';
const EMAIL_HINT_ID = 'setup-email-hint';
function withHint(f: Flag, hintId: string): Flag {
  return { ...f, describedBy: [hintId, f.describedBy].filter(Boolean).join(' ') };
}

function shownBadKey(form: SetupFormHook): FieldKey | undefined {
  return form.error === null ? undefined : badCheck(form)?.key;
}

function StepBody({ form }: { form: SetupFormHook }) {
  const Body = STEP_BODIES[form.step - 1];
  return Body ? <Body form={form} /> : null;
}

const STEP_BODIES = [StepYou, StepSignIn, StepAI, StepCheck] as const;

// About you, part one: who you are and where your page lives.
function StepYou({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  return (
    <div className="flex flex-col gap-6 rise">
      <Field label={t('name')}>
        <input
          id="setup-full" {...ariaFlag(flagFor(form, 'full'))}
          type="text" value={form.form.full}
          onChange={(e) => form.setField('full', e.target.value)}
          data-testid="full" className="sm-field-input sm-field-lg" autoComplete="name"
          placeholder={t('namePlaceholder')}
        />
      </Field>
      <AddressLine url={form.form.publicUrl} />
      <HandleDisclosure form={form} />
    </div>
  );
}

function AddressLine({ url }: { url: string }) {
  const t = useTranslations('auth.setup.design');
  return (
    <div className="flex flex-col gap-1 border-t border-(--color-rule) pt-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('address')}</div>
      <div className="font-serif text-lead text-(--color-ink) break-all" data-testid="public-url-shown">{url}</div>
      <div className="font-serif text-small text-(--color-muted)">{t('addressHint')}</div>
    </div>
  );
}

// The short name in admin links: the product needs it; a newcomer does not need to think about it.
// Closed by default and never tied to the value (tying it to `handle === ''` snapped it shut on the
// first keystroke of the name and moved NEXT); it opens only when its own error is the one shown.
function HandleDisclosure({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  return (
    <details className="border-t border-(--color-rule) pt-4" open={flagFor(form, 'handle').invalid}>
      {/* The summary names the field (aria-labelledby): the name is written once. */}
      <summary id="setup-handle-name" className="sm-hit mono text-meta tracking-[0.08em] text-(--color-muted) cursor-pointer"><span className="sm-g-more">{t('handleMore')}</span></summary>
      <div className="mt-4 flex flex-col gap-2">
        <input
          id="setup-handle" {...ariaFlag(withHint(flagFor(form, 'handle'), HANDLE_HINT_ID))}
          type="text" value={form.form.handle} aria-labelledby="setup-handle-name" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => form.setField('handle', e.target.value)}
          data-testid="handle" className="sm-field-input sm-mono"
        />
        <p id={HANDLE_HINT_ID} className="font-serif text-small text-(--color-muted)">{t('handleHint')}</p>
      </div>
    </details>
  );
}

// About you, part two: how you sign in.
function StepSignIn({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  return (
    <div className="flex flex-col gap-6 rise">
      <Field label={t('email')} hint={t('emailHint')} hintId={EMAIL_HINT_ID}>
        <input
          id="setup-email" {...ariaFlag(withHint(flagFor(form, 'email'), EMAIL_HINT_ID))}
          type="email" value={form.form.email}
          onChange={(e) => form.setField('email', e.target.value)} data-testid="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="sm-field-input"
        />
      </Field>
      {/* The label is the field's name; the 12-character rule is the hint, read after the name. */}
      <Field label={t('password')} hint={t('passwordHint')} hintId={PASSWORD_HINT_ID} htmlFor="setup-password">
        <SecretInput
          id="setup-password" {...withHint(flagFor(form, 'password'), PASSWORD_HINT_ID)}
          testid="password" value={form.form.password}
          onChange={(v) => form.setField('password', v)} className="sm-field-input"
        />
      </Field>
      <Field label={t('confirm')} htmlFor="setup-passwordConfirm">
        <SecretInput
          id="setup-passwordConfirm" {...flagFor(form, 'passwordConfirm')}
          testid="password-confirm" value={form.form.passwordConfirm} onChange={(v) => form.setField('passwordConfirm', v)} className="sm-field-input"
        />
      </Field>
    </div>
  );
}

// Your AI: one question, a recommended answer first, the others behind a disclosure.
function StepAI({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  return (
    <div className="flex flex-col gap-6 rise">
      <div className="flex flex-col gap-2">
        <h2 id="setup-ai-which" className="font-serif text-lead text-(--color-ink) m-0">{t('aiWhich')}</h2>
        <p className="font-serif text-body text-(--color-muted)">{t('aiWhy')}</p>
      </div>
      <ProviderChoice form={form} labelledBy="setup-ai-which" />
      <ProviderKeyField form={form} {...flagFor(form, 'aiKey')} />
      <ProviderModelField form={form} />
    </div>
  );
}

// Check: what the page will be, in sentences rather than a field dump.
function StepCheck({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  const f = form.form;
  const ai = f.aiKey === '' ? t('checkNoAI') : `${form.provider.label} · ${f.aiModel}`;
  return (
    <div className="flex flex-col gap-2 rise">
      <h2 className="font-serif text-lead text-(--color-ink) m-0 mb-2">{t('checkTitle')}</h2>
      <CheckRow id="name" label={t('checkName')} value={f.full} onChange={() => form.goTo(1)} />
      {/* The address is not asked (step 1 shows it as fixed text), so its row has no "change". */}
      <CheckRow id="address" label={t('checkAddress')} value={f.publicUrl} />
      <CheckRow id="email" label={t('checkEmail')} value={f.email} onChange={() => form.goTo(2)} />
      <CheckRow id="ai" label={t('checkAI')} value={ai} onChange={() => form.goTo(3)} />
    </div>
  );
}

type CheckRowProps = { id: string; label: string; value: string; onChange?: () => void };

// CheckRow —— one reviewed answer and, when the owner can change it, a "change" link back to the
// step that asked it.
function CheckRow({ id, label, value, onChange }: CheckRowProps) {
  const labelId = `setup-check-${id}`;
  return (
    // The form is five window columns wide (sm-w-5); the row reuses those five whole tracks: 2 + 3.
    // On a phone it is the full six columns: 3 + 3.
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-(--grid-gutter) border-t border-(--color-rule) py-3 items-baseline">
      <span id={labelId} className="sm:col-span-2 min-w-0 mono text-meta tracking-[0.08em] text-(--color-muted)">{label}</span>
      <span className="sm:col-span-3 min-w-0 flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="min-w-0 font-serif text-body text-(--color-ink) break-words">{value}</span>
        {onChange ? <ChangeBtn id={id} labelId={labelId} onChange={onChange} /> : null}
      </span>
    </div>
  );
}

// ChangeBtn —— named by its visible word, then the row label ("change your name"): the review has
// several "change" links, and each must say which answer it changes.
function ChangeBtn({ id, labelId, onChange }: { id: string; labelId: string; onChange: () => void }) {
  const t = useTranslations('auth.setup.design');
  const btnId = `setup-change-btn-${id}`;
  return (
    <button type="button" onClick={onChange} id={btnId} aria-labelledby={`${btnId} ${labelId}`} data-testid={`setup-change-${id}`} className="sm-hit inline-flex items-center mono text-meta tracking-[0.04em] text-(--color-ink) underline underline-offset-4">
      {t('change')}
    </button>
  );
}

function SetupNav({ form }: { form: SetupFormHook }) {
  return (
    <div className="flex flex-col gap-4 pt-2">
      {/* What the step still needs sits above the button, so it is on screen wherever the button is.
          The button stays enabled (MWG forms): a press on an incomplete step shows the error and
          moves focus to the field it is about. Only steps 1–2 can be incomplete, so steps 3–4
          reserve no line for it and START MY PAGE comes up the page. */}
      {form.step <= 2 ? <WhyDisabled form={form} /> : null}
      {/* DOM order is the visual order (MWG: no CSS reordering away from Tab order): "back", then
          the primary. On a phone they stack and the primary takes the whole line. */}
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <BackBtn step={form.step} onBack={form.back} busy={form.busy} />
        <PrimaryBtn step={form.step} busy={form.busy} />
      </div>
      <SkipLine step={form.step} />
    </div>
  );
}

// What the step is still waiting for, in one sentence above the button.
const NEED: readonly { step: Step; ok: (f: SetupFormHook['form']) => boolean; key: 'needName' | 'needHandle' | 'needEmail' | 'needPassword' }[] = [
  { step: 1, ok: (f) => f.full.trim() !== '', key: 'needName' },
  { step: 1, ok: (f) => f.handle !== '', key: 'needHandle' },
  { step: 2, ok: (f) => f.email.trim() !== '', key: 'needEmail' },
  { step: 2, ok: (f) => f.password !== '' && f.password === f.passwordConfirm, key: 'needPassword' },
];

function WhyDisabled({ form }: { form: SetupFormHook }) {
  const t = useTranslations('auth.setup.design');
  const missing = form.canAdvance ? undefined : NEED.find((n) => n.step === form.step && !n.ok(form.form));
  // The live region stays mounted; only its text changes, so the reason is announced.
  return (
    <p className="sm-status-line-2 font-serif text-small text-(--color-muted)" role="status">{missing && t(missing.key)}</p>
  );
}

// On the AI step, skipping is a visible choice with its consequence, not a footnote.
// A press while a step runs is ignored by the form's usePendingSubmit; it is never disabled.
function SkipLine({ step }: { step: Step }) {
  const t = useTranslations('auth.setup.design');
  return step === 3 ? (
    <button type="submit" className="sm-hit self-start text-left mono text-meta tracking-[0.04em] text-(--color-muted) hover:text-(--color-ink) underline underline-offset-4">
      {t('skip')}
    </button>
  ) : null;
}

function BackBtn({ step, onBack, busy }: { step: Step; onBack: () => void; busy: boolean }) {
  const t = useTranslations('auth.setup');
  return step === 1 ? <span /> : (
    <button
      type="button" onClick={busy ? undefined : onBack}
      className="sm-hit self-start sm:self-center whitespace-nowrap mono text-meta tracking-[0.08em] text-(--color-muted) hover:text-(--color-ink)"
    >
      <span className="sm-g-back">{t('back')}</span>
    </button>
  );
}

const PRIMARY_LABEL: Record<Step, 'toSignIn' | 'toStage2' | 'toStage3' | 'claim'> = {
  1: 'toSignIn', 2: 'toStage2', 3: 'toStage3', 4: 'claim',
};
// P-glyph: screens 1–3 go to the next step (→); the last one submits the form (↵).
const PRIMARY_GLYPH: Record<Step, string> = {
  1: 'sm-g-next', 2: 'sm-g-next', 3: 'sm-g-next', 4: 'sm-g-enter',
};

function PrimaryBtn({ step, busy }: { step: Step; busy: boolean }) {
  return (
    <button
      type="submit" aria-busy={busy || undefined}
      data-testid={step === 4 ? 'submit' : 'next'}
      className="sm-pending sm-hit mono text-meta tracking-[0.14em] uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3 hover:bg-(--color-accent) transition-colors"
    >
      <PrimaryLabel step={step} />
    </button>
  );
}

// Same words while it works (settled rule); sm-pending's "…" after them is decoration.
function PrimaryLabel({ step }: { step: Step }) {
  const d = useTranslations('auth.setup.design');
  const text = {
    toSignIn: d('toSignIn'), toStage2: d('toStage2'), toStage3: d('toStage3'), claim: d('claim'),
  }[PRIMARY_LABEL[step]];
  return <span className={PRIMARY_GLYPH[step]}>{text}</span>;
}

// The error line, always in the page. An error about a field moves focus into that field, which
// lists this line in aria-describedby: it sits in the plain part. An error about no field (a claim
// the server refused) moves no focus: it sits in the always-mounted live part. Read once either way.
// sm-status-line-2: two lines reserved (the longest error wraps on a phone), so the step's buttons
// below do not move when an error appears.
function FormError({ message, onField }: { message: SetupError | null; onField: boolean }) {
  const said = message ? <ErrorText message={message} /> : null;
  const [inLive, inPlain] = onField ? [null, said] : [said, null];
  return <div id={ERROR_ID} className="sm-status-line-2 font-serif text-body text-(--color-accent)"><div role="status">{inLive}</div>{inPlain}</div>;
}

// ErrorText —— every error is a message key, a failed claim's too (the hook maps its code).
function ErrorText({ message }: { message: SetupError }) {
  const t = useTranslations('auth.setup.design');
  return <span data-testid="error">{t(message.key, message.values)}</span>;
}
