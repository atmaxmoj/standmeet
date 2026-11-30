// use-password-reset-form —— /account/reset?t=... form state machine.
//
// Frontend validation: new >= 12 chars + new == confirm. Submits POST
// /api/v1/account/reset-password { token, new_password }.
// Returns true on success (caller does router.push('/login')); on failure sets
// error to a message key under `auth` (the form renders it with t(), n = the minimum length).

'use client';

import { useCallback, useState } from 'react';

import { resetPassword } from '@/lib/api/auth';
import { authErrorKey, type GuardErrorKey } from '@/lib/auth/auth-error';

// The reset route is rate-limited too, so the guard's keys can come back here.
export type ResetErrorKey =
  | 'errors.resetShort' | 'errors.resetMatch' | 'errors.resetToken' | 'errors.resetFailed' | GuardErrorKey;

const RESET_CODES: Partial<Record<string, ResetErrorKey>> = {
  unauthorized: 'errors.resetToken', password_too_short: 'errors.resetShort',
};

export interface PasswordResetFormHook {
  next: string;
  confirm: string;
  busy: boolean;
  error: ResetErrorKey | null;
  setNext: (v: string) => void;
  setConfirm: (v: string) => void;
  submit: (token: string) => Promise<boolean>;
}

export const MIN_RESET_PASSWORD = 12;

export function usePasswordResetForm(): PasswordResetFormHook {
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ResetErrorKey | null>(null);

  const submit = useCallback(async (token: string): Promise<boolean> => {
    const valid = validate(next, confirm);
    if (valid !== null) { setError(valid); return false; }
    setError(null);
    setBusy(true);
    const ok = await callReset(token, next, setError);
    setBusy(false);
    return ok;
  }, [next, confirm]);

  return { next, confirm, busy, error, setNext, setConfirm, submit };
}

function validate(next: string, confirm: string): ResetErrorKey | null {
  if (next.length < MIN_RESET_PASSWORD) return 'errors.resetShort';
  if (next !== confirm) return 'errors.resetMatch';
  return null;
}

async function callReset(
  token: string, newPassword: string, setError: (m: ResetErrorKey | null) => void,
): Promise<boolean> {
  try {
    await resetPassword({ token, new_password: newPassword });
    return true;
  } catch (e) {
    setError(authErrorKey(e, RESET_CODES, 'errors.resetFailed'));
    return false;
  }
}
