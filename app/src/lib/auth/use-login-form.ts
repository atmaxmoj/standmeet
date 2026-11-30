// use-login-form —— owner sign-in state machine.
//
// Business rules:
//   - email + password must be non-empty
//   - submit calls /api/admin/login; on success the backend writes a session cookie
//   - error is one message key under `auth` (401 = "that email and password don't match")
// The busy lock prevents double submission.

import { useCallback, useState } from 'react';

import { login, type LoginResult } from '@/lib/api/auth';
import { authErrorKey, type GuardErrorKey } from '@/lib/auth/auth-error';

export type LoginErrorKey =
  | 'errors.loginBlank' | 'login.badCredentials' | 'errors.loginFailed' | GuardErrorKey;

const LOGIN_CODES: Partial<Record<string, LoginErrorKey>> = { unauthorized: 'login.badCredentials' };

export interface LoginFormHook {
  email: string;
  password: string;
  captchaToken: string;
  error: LoginErrorKey | null;
  busy: boolean;
  setEmail: (v: string) => void;
  setPassword: (v: string) => void;
  setCaptchaToken: (v: string) => void;
  submit: () => Promise<LoginResult | null>;
}

export function useLoginForm(): LoginFormHook {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [error, setError] = useState<LoginErrorKey | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(async (): Promise<LoginResult | null> => {
    const blank = email.trim() === '' || password === '';
    if (blank) { setError('errors.loginBlank'); return null; }
    setError(null);
    setBusy(true);
    try {
      return await login({ email: email.trim(), password, captcha_token: captchaToken });
    } catch (e) {
      setError(authErrorKey(e, LOGIN_CODES, 'errors.loginFailed'));
      return null;
    } finally {
      setBusy(false);
    }
  }, [email, password, captchaToken]);

  return {
    email, password, captchaToken, error, busy,
    setEmail, setPassword, setCaptchaToken, submit,
  };
}
