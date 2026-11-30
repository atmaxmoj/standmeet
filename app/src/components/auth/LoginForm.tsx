// LoginForm — owner sign-in form. All business logic lives in the useLoginForm hook.

'use client';

import { useTranslations } from 'next-intl';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { SecretInput } from '@/components/atoms/SecretInput';
import { Field } from '@/components/auth/Field';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';

import { sessionStore } from '@/lib/admin/use-admin-session';
import { useCaptchaSiteKey } from '@/lib/auth/use-captcha-site-key';
import { useLoginForm } from '@/lib/auth/use-login-form';
import { usePendingSubmit } from '@/lib/ui/use-pending';

// The submit button is never greyed to stop a submit: pressing it with the check unfinished says so.
// The check sits below the error line, so the sentence points down at it.
const CAPTCHA_ERROR: Record<string, string | null> = { true: 'login.finishCheck', false: null };

export function LoginForm() {
  const router = useRouter();
  const form = useLoginForm();
  const captcha = useCaptchaSiteKey();
  const [localError, setLocalError] = useState<string | null | undefined>(null);
  const pending = captchaPending(captcha.siteKey, form.captchaToken);
  // usePendingSubmit ignores a repeat press while the sign-in runs; the button is never disabled.
  const { onSubmit } = usePendingSubmit(useSubmitHandler(form, router, pending, () => setLocalError(CAPTCHA_ERROR[String(pending)])));
  const error = useErrorSentence(form.error ?? localError, captcha.siteKey);
  return <LoginShell form={form} captcha={captcha} onSubmit={onSubmit} error={error} />;
}

// With the human check on the page, the over-limit answer points at it (the server says the same).
const WITH_CHECK: Record<string, string> = { 'errors.tooMany': 'errors.tooManyCheck' };

function shownKey(key: string, siteKey: string): string {
  return siteKey === '' ? key : (WITH_CHECK[key] ?? key);
}

// The hook's message key (under `auth`) → the sentence, in the page's language (Nielsen 9).
function useErrorSentence(key: string | null | undefined, siteKey: string): string | null {
  const t = useTranslations('auth');
  return key ? t(shownKey(key, siteKey)) : null;
}

function useSubmitHandler(
  form: ReturnType<typeof useLoginForm>, router: AppRouterInstance,
  pending: boolean, sayCaptcha: () => void,
): () => Promise<void> {
  return useCallback(async () => {
    sayCaptcha();
    const result = pending ? null : await form.submit();
    result && enterAfterLogin(router);
  }, [form, router, pending, sayCaptcha]);
}

interface ShellProps {
  form: ReturnType<typeof useLoginForm>;
  captcha: ReturnType<typeof useCaptchaSiteKey>;
  onSubmit: (e: React.FormEvent) => Promise<void> | void;
  error: string | null | undefined;
}

const ERROR_ID = 'login-error';

function LoginShell({ form, captcha, onSubmit, error }: ShellProps) {
  const t = useTranslations('auth.login');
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
      <LoginFormBody form={form} captcha={captcha} onSubmit={onSubmit} error={error} />
      <a
        href="/recover"
        data-testid="recover-link"
        className="mono text-meta tracking-[0.06em] text-(--color-muted) hover:text-(--color-ink) mt-6 sm-hit inline-flex items-center"
      >
        <span className="sm-g-next">{t('recoverLink')}</span>
      </a>
    </section>
  );
}

function LoginFormBody({ form, captcha, onSubmit, error }: ShellProps) {
  const t = useTranslations('auth.login');
  const invalid = Boolean(error);
  return (
    <form onSubmit={onSubmit} className="mt-12 space-y-5">
      <Field label={t('email')}>
        <input
          type="email"
          value={form.email}
          onChange={(e) => form.setEmail(e.target.value)}
          placeholder="you@example.com"
          readOnly={form.busy}
          data-testid="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? ERROR_ID : undefined}
          className="sm-field-input"
        />
      </Field>
      <PasswordField form={form} invalid={invalid} />
      <FormError message={error} />
      <CaptchaSlot siteKey={captcha.siteKey} onToken={form.setCaptchaToken} />
      <SubmitRow busy={form.busy} />
    </form>
  );
}

function CaptchaSlot({ siteKey, onToken }: { siteKey: string; onToken: (v: string) => void }) {
  return siteKey ? <TurnstileWidget siteKey={siteKey} onToken={onToken} /> : null;
}

// A failed sign-in names neither field, so both carry the flag and point at the one error line.
const DESCRIBED_BY: Record<string, string | undefined> = { true: ERROR_ID, false: undefined };

function PasswordField({ form, invalid }: { form: ReturnType<typeof useLoginForm>; invalid: boolean }) {
  const t = useTranslations('auth.login');
  return (
    <Field label={t('password')} htmlFor="login-password">
      <SecretInput
        id="login-password"
        testid="password"
        value={form.password}
        onChange={form.setPassword}
        invalid={invalid}
        describedBy={DESCRIBED_BY[String(invalid)]}
        placeholder="••••••••••••"
        readOnly={form.busy}
        autoComplete="current-password"
        className="sm-field-input"
      />
    </Field>
  );
}

function SubmitRow({ busy }: { busy: boolean }) {
  const t = useTranslations('auth.login');
  return (
    <div className="flex items-baseline justify-end pt-2">
      <button
        type="submit"
        aria-busy={busy || undefined}
        data-testid="submit"
        className="sm-pending sm-hit mono text-meta tracking-widest uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3"
      >
        {/* Same words while it works (settled rule); aria-busy + sm-pending carry it, never disabled. */}
        <span className="sm-g-enter">{t('submit')}</span>
      </button>
    </div>
  );
}

function captchaPending(siteKey: string, captchaToken: string): boolean {
  return siteKey !== '' && captchaToken === '';
}

// enterAfterLogin — must reset sessionStore before routing on after a
// successful login. A prior /admin probe may have cached it as 'error'
// (unauthorized); without the reset, AdminShell mounts and immediately
// judges unauthed → bounces back to /login, an infinite login loop.
// Routes to ?next= when the page that sent the owner here asked to return
// (the phone's /cue links as /login?next=/cue), otherwise to /admin.
function enterAfterLogin(router: AppRouterInstance): void {
  sessionStore.getState().reset();
  router.push(afterLoginPath());
}

// afterLoginPath — the ?next= return path, but only an in-app path, never an
// external URL (open-redirect guard: reject anything not starting with a single
// slash). Defaults to /admin.
function afterLoginPath(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  // /^\/[^/]/ = a single leading slash then a non-slash: an in-app path, rejecting
  // null, "/", and protocol-relative "//host" (open-redirect).
  return next && /^\/[^/]/.test(next) ? next : '/admin';
}

// One polite live region that is always in the page; only its text changes, so the error is read.
// sm-status-line-2 reserves two lines (the longest error wraps), so SIGN IN does not move when an
// error appears.
function FormError({ message }: { message: string | null | undefined }) {
  return (
    <div role="status" id={ERROR_ID} className="sm-status-line-2 mono text-meta tracking-[0.06em] text-(--color-accent)">
      {message ? <span data-testid="error">{message}</span> : null}
    </div>
  );
}
