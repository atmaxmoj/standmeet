// auth-error —— a failed sign-in, recovery or reset, as a message key under `auth` (P-i18n: the
// forms render it with t(); the server's English sentence never reaches the page). lib/api/auth
// puts the server's error code in the Error's `cause`. The sign-in guard (rate limit, human check)
// fronts both login and recover, so its codes are shared.

export type GuardErrorKey = 'errors.tooMany' | 'errors.checkFailed' | 'errors.unavailable';

const GUARD: Partial<Record<string, GuardErrorKey>> = {
  rate_limited: 'errors.tooMany',
  captcha_failed: 'errors.checkFailed',
  rate_limit_unavailable: 'errors.unavailable',
};

function causeCode(e: unknown): string {
  return e instanceof Error && typeof e.cause === 'string' ? e.cause : '';
}

// authErrorKey —— the form's own codes first, then the guard's, else the form's fallback.
export function authErrorKey<K extends string>(
  e: unknown, own: Partial<Record<string, K>>, fallback: K,
): K | GuardErrorKey {
  const code = causeCode(e);
  return own[code] ?? GUARD[code] ?? fallback;
}
