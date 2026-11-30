// PasswordResetForm — /account/reset?t=... form.
//
// Flow: an operator on the server runs the `standmeet password-reset`
// subcommand to issue a token, then opens the copied link in a browser.
// Here we read the token from the query + take the new password twice →
// POST /api/v1/account/reset-password { token, new_password }.
// Success → /login. Any failure shows a unified "invalid or expired".
// Missing token → point the owner at the server CLI.

'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams, useRouter } from 'next/navigation';
import { useCallback, useRef } from 'react';

import { SecretInput } from '@/components/atoms/SecretInput';
import { Field } from '@/components/auth/Field';
import { MIN_RESET_PASSWORD, usePasswordResetForm, type PasswordResetFormHook } from '@/lib/auth/use-password-reset-form';
import { Announcer, usePointAt } from '@/lib/ui/announce';
import { usePendingSubmit } from '@/lib/ui/use-pending';

export function PasswordResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get('t') ?? '';
  const hook = usePasswordResetForm();
  const nextRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLInputElement | null>(null);

  // A failure moves focus to the field to fix, after the render that wrote the error, so the
  // field's describedby reads it once (focusOrSay; Enter in that field: the page announcer).
  const point = usePointAt(ERROR_ID);
  // usePendingSubmit ignores a repeat press while the reset runs; the button is never disabled.
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    const ok = await hook.submit(token);
    ok ? router.push('/login') : point({ next: nextRef, confirm: confirmRef }[badField(hook)]);
  }, [hook, token, router, point]));

  const refs: Refs = { next: nextRef, confirm: confirmRef };
  return token === '' ? <MissingToken /> : <ResetUI hook={hook} onSubmit={onSubmit} refs={refs} />;
}

type FieldKey = 'next' | 'confirm';
type Refs = Record<FieldKey, React.RefObject<HTMLInputElement | null>>;

// badField — the field a failed reset is about: the confirmation when only it disagrees,
// otherwise the new password (too short, or the link itself was refused).
function badField(hook: PasswordResetFormHook): FieldKey {
  return hook.next.length >= 12 && hook.next !== hook.confirm ? 'confirm' : 'next';
}

function MissingToken() {
  const t = useTranslations('auth.reset');
  return (
    <section className="rise">
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
        {t('eyebrow')}
      </div>
      <h1 className="font-serif text-(--color-ink) text-display tracking-[-0.02em]">
        {t('missingHeading')}<span className="text-(--color-ink)">.</span>
      </h1>
      <p className="font-serif italic text-(--color-muted) mt-4 text-lead">
        {t.rich('missingHelp', {
          code: (chunks) => (
            <code className="mono text-(--color-ink) bg-(--color-surface) px-2 py-1">
              {chunks}
            </code>
          ),
        })}
      </p>
    </section>
  );
}

interface ResetUIProps {
  hook: PasswordResetFormHook;
  onSubmit: (e: React.FormEvent) => Promise<void> | void;
  refs: Refs;
}

function ResetUI({ hook, onSubmit, refs }: ResetUIProps) {
  const t = useTranslations('auth.reset');
  return (
    <section className="rise">
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
        {t('eyebrow')}
      </div>
      <h1 className="font-serif text-(--color-ink) text-display font-normal tracking-[-0.02em]">
        {t('headingA')}<br />{t('headingB')}<span className="text-(--color-ink)">.</span>
      </h1>
      <p className="font-serif italic text-(--color-muted) mt-4 text-lead">
        {t('lede')}
      </p>
      <ResetFormBody hook={hook} onSubmit={onSubmit} refs={refs} />
      {/* A failure on the field that already has focus (Enter pressed in it) is said here. */}
      <Announcer />
    </section>
  );
}

const ERROR_ID = 'reset-error';
type Flag = { invalid: boolean; describedBy?: string };
const FLAG_ON: Flag = { invalid: true, describedBy: ERROR_ID };
const FLAG_OFF: Flag = { invalid: false };

// flagFor —— only the field the shown error is about carries aria-invalid and the error line.
function flagFor(hook: PasswordResetFormHook, key: FieldKey): Flag {
  return hook.error !== null && badField(hook) === key ? FLAG_ON : FLAG_OFF;
}

// The 12-character rule is the field's hint, read after its name — not packed into the label.
const NEXT_HINT_ID = 'reset-next-hint';

function withHint(f: Flag): Flag {
  return { ...f, describedBy: [NEXT_HINT_ID, f.describedBy].filter(Boolean).join(' ') };
}

function ResetFormBody({ hook, onSubmit, refs }: ResetUIProps) {
  const d = useTranslations('auth.setup.design');
  const t = useTranslations('auth.reset');
  return (
    <form onSubmit={onSubmit} className="mt-12 space-y-5">
      <Field label={t('newPassword')} hint={d('passwordHint')} hintId={NEXT_HINT_ID} htmlFor="reset-new-password">
        <SecretInput
          id="reset-new-password" inputRef={refs.next} {...withHint(flagFor(hook, 'next'))}
          testid="reset-new-password" value={hook.next} onChange={hook.setNext}
          readOnly={hook.busy} autoComplete="new-password" className="sm-field-input"
        />
      </Field>
      <Field label={t('confirmPassword')} htmlFor="reset-confirm-password">
        <SecretInput
          id="reset-confirm-password" inputRef={refs.confirm} {...flagFor(hook, 'confirm')}
          testid="reset-confirm-password" value={hook.confirm} onChange={hook.setConfirm}
          readOnly={hook.busy} autoComplete="new-password" className="sm-field-input"
        />
      </Field>
      <ErrorLine message={hook.error} />
      <SubmitRow busy={hook.busy} />
    </form>
  );
}

// Always in the page and not live: every failure moves focus into the field it is about, which
// lists this line in aria-describedby, so the error is read once. `message` is the hook's key under
// `auth`.
function ErrorLine({ message }: { message: string | null }) {
  const t = useTranslations('auth');
  return (
    // sm-status-line-2: two lines reserved (the longest error wraps), so the submit below does not
    // move when an error appears.
    <div id={ERROR_ID} className="sm-status-line-2 mono text-meta tracking-[0.06em] text-(--color-accent)">
      <span data-testid="reset-error">{message ? t(message, { n: MIN_RESET_PASSWORD }) : null}</span>
    </div>
  );
}

function SubmitRow({ busy }: { busy: boolean }) {
  const t = useTranslations('auth.reset');
  return (
    <div className="flex items-baseline justify-end pt-2">
      <button
        type="submit"
        aria-busy={busy || undefined}
        data-testid="reset-submit"
        className="sm-pending sm-hit mono text-meta tracking-widest uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3"
      >
        {/* Same words while it works (settled rule); aria-busy + sm-pending carry it, never disabled. */}
        <span className="sm-g-enter">{t('submit')}</span>
      </button>
    </div>
  );
}
