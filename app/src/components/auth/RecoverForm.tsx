// RecoverForm — #100 account recovery. When locked out, enter email + recovery
// phrase to sign back in. Success → backend writes a session cookie → land on
// /admin to change the password. All business logic lives in useRecoverForm.

'use client';

import { useTranslations } from 'next-intl';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useRouter } from 'next/navigation';
import { useCallback, useRef } from 'react';

import { Field } from '@/components/auth/Field';
import { sessionStore } from '@/lib/admin/use-admin-session';
import { useRecoverForm, type RecoverFormHook } from '@/lib/auth/use-recover-form';
import { Announcer, usePointAt } from '@/lib/ui/announce';
import { usePendingSubmit } from '@/lib/ui/use-pending';

type FieldRef = React.RefObject<HTMLInputElement | null>;

function fieldToFix(email: string, emailRef: FieldRef, phraseRef: FieldRef): FieldRef {
  return email.trim() === '' ? emailRef : phraseRef;
}

export function RecoverForm() {
  const router = useRouter();
  const form = useRecoverForm();
  const t = useTranslations('auth.recover');
  const emailRef = useRef<HTMLInputElement | null>(null);
  const phraseRef = useRef<HTMLInputElement | null>(null);
  // A failure moves focus to the field to fix (an empty email first, else the phrase), after the
  // render that wrote the error, so the field's describedby reads it once (focusOrSay).
  const point = usePointAt(ERROR_ID);
  // usePendingSubmit ignores a repeat press while recovery runs; the button is never disabled.
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    const ok = await form.submit();
    ok ? enterAdmin(router) : point(fieldToFix(form.email, emailRef, phraseRef));
  }, [form, router, point]));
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
      <RecoverBody form={form} onSubmit={onSubmit} emailRef={emailRef} phraseRef={phraseRef} />
      <a
        href="/login"
        className="mono text-meta tracking-[0.06em] text-(--color-muted) hover:text-(--color-ink) mt-6 sm-hit inline-flex items-center"
      >
        <span className="sm-g-back">{t('backLink')}</span>
      </a>
      {/* A failure on the field that already has focus (Enter pressed in it) is said here. */}
      <Announcer />
    </section>
  );
}

// enterAdmin — reset sessionStore before routing into admin after success
// (same as LoginForm: guards against a prior unauthed probe caching a state
// that bounces AdminShell back to /login in a loop).
function enterAdmin(router: AppRouterInstance): void {
  sessionStore.getState().reset();
  router.push('/admin');
}

interface BodyProps {
  form: RecoverFormHook;
  onSubmit: (e: React.FormEvent) => Promise<void> | void;
  emailRef: React.RefObject<HTMLInputElement | null>;
  phraseRef: React.RefObject<HTMLInputElement | null>;
}

const ERROR_ID = 'recover-error';
// The recovery error does not say which field was wrong, so both carry it while it shows.
const DESCRIBED_BY: Record<string, string | undefined> = { true: ERROR_ID, false: undefined };

function RecoverBody({ form, onSubmit, emailRef, phraseRef }: BodyProps) {
  const t = useTranslations('auth.recover');
  const invalid = form.error !== null;
  const describedBy = DESCRIBED_BY[String(invalid)];
  return (
    <form onSubmit={onSubmit} className="mt-12 space-y-5">
      <Field label={t('email')}>
        <input
          ref={emailRef}
          type="email" value={form.email} onChange={(e) => form.setEmail(e.target.value)}
          placeholder="you@example.com" readOnly={form.busy} data-testid="email"
          aria-invalid={invalid} aria-describedby={describedBy}
          autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="sm-field-input"
        />
      </Field>
      <Field label={t('phrase')}>
        <input
          ref={phraseRef}
          type="text" value={form.phrase} onChange={(e) => form.setPhrase(e.target.value)}
          placeholder="k7m2-9xqp-…" readOnly={form.busy} data-testid="recovery-phrase"
          aria-invalid={invalid} aria-describedby={describedBy}
          autoComplete="off" spellCheck={false} className="sm-field-input sm-mono"
        />
      </Field>
      <RecoverError message={form.error} />
      <div className="flex items-baseline justify-end pt-2">
        <button
          type="submit" aria-busy={form.busy || undefined} data-testid="submit"
          className="sm-pending sm-hit mono text-meta tracking-widest uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3"
        >
          {/* Same words while it works (settled rule); aria-busy + sm-pending carry it, never disabled. */}
          <span className="sm-g-enter">{t('submit')}</span>
        </button>
      </div>
    </form>
  );
}

// Always in the page and not live: every failure moves focus into a field that lists this line in
// aria-describedby, so the error is read once. `message` is the hook's key under `auth`.
function RecoverError({ message }: { message: string | null }) {
  const t = useTranslations('auth');
  return (
    // sm-status-line-2: two lines reserved (the longest error wraps), so the submit below does not
    // move when an error appears.
    <div id={ERROR_ID} className="sm-status-line-2 mono text-meta tracking-[0.06em] text-(--color-accent)">
      <span data-testid="error">{message ? t(message) : null}</span>
    </div>
  );
}
