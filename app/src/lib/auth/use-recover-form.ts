// use-recover-form —— #100 account recovery state machine (mirrors use-login-form).
//
// Business rules:
//   - email + recovery phrase must be non-empty
//   - submit calls /api/admin/recover; on success the backend writes a session cookie (same as login)
//   - error is one message key under `auth` (401 = "email or recovery phrase incorrect")
// The busy lock prevents double submission.

import { useCallback, useState } from 'react';

import { recover } from '@/lib/api/auth';
import { authErrorKey, type GuardErrorKey } from '@/lib/auth/auth-error';

export type RecoverErrorKey =
  | 'errors.recoverBlank' | 'errors.recoverInvalid' | 'errors.recoverFailed' | GuardErrorKey;

const RECOVER_CODES: Partial<Record<string, RecoverErrorKey>> = {
  recovery_invalid: 'errors.recoverInvalid', unauthorized: 'errors.recoverInvalid',
};

export interface RecoverFormHook {
  email: string;
  phrase: string;
  error: RecoverErrorKey | null;
  busy: boolean;
  setEmail: (v: string) => void;
  setPhrase: (v: string) => void;
  submit: () => Promise<boolean>;
}

export function useRecoverForm(): RecoverFormHook {
  const [email, setEmail] = useState('');
  const [phrase, setPhrase] = useState('');
  const [error, setError] = useState<RecoverErrorKey | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(async (): Promise<boolean> => {
    const blank = email.trim() === '' || phrase.trim() === '';
    if (blank) { setError('errors.recoverBlank'); return false; }
    setError(null);
    setBusy(true);
    try {
      await recover({ email: email.trim(), recovery_phrase: phrase.trim() });
      return true;
    } catch (e) {
      setError(authErrorKey(e, RECOVER_CODES, 'errors.recoverFailed'));
      return false;
    } finally {
      setBusy(false);
    }
  }, [email, phrase]);

  return { email, phrase, error, busy, setEmail, setPhrase, submit };
}
