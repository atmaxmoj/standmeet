import { z } from 'zod';
// use-handle —— owner changes the URL handle.
// PATCH /api/admin/handle; the backend keeps the old value in handle_aliases,
// so old links still resolve (see internal/postgres/auth.go GetByHandle).
//
// A valid handle = `[a-z0-9-]{2,64}` (matches backend usecases.UpdateOwnerHandle).

import { useCallback, useState } from 'react';

import { adminAPI } from '@/lib/api/admin';
import { fieldOf, useErrorText } from '@/lib/ui/error-text';

export interface HandleHook {
  pending: boolean;
  error: string | null;
  // refused —— counts the saves the server refused because of the handle itself (handle_taken), so
  // the editor marks and focuses the field after each one.
  refused: number;
  // errorOnField —— the current error is about the handle (focus moves into the field, which reads
  // it), not a failure that moves no focus.
  errorOnField: boolean;
  update: (raw: string) => Promise<string | null>;
  clearError: () => void;
}

const HandleRespSchema = z.object({ handle: z.string() });

export function useHandle(): HandleHook {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(0);
  const [errorOnField, setErrorOnField] = useState(false);
  const errText = useErrorText();

  const update = useCallback(async (raw: string): Promise<string | null> => {
    setPending(true);
    setError(null);
    try {
      const res = await adminAPI.patch('/handle', { handle: raw }, HandleRespSchema);
      return res.handle;
    } catch (e) {
      const onField = fieldOf(e) === 'handle';
      setError(errText(e));
      setErrorOnField(onField);
      if (onField) setRefused((n) => n + 1);
      return null;
    } finally {
      setPending(false);
    }
  }, [errText]);

  const clearError = useCallback(() => setError(null), []);
  return { pending, error, refused, errorOnField, update, clearError };
}

const HANDLE_PATTERN = /^[a-z0-9-]{2,64}$/;

export function sanitizeHandle(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidHandle(sanitized: string): boolean {
  return HANDLE_PATTERN.test(sanitized);
}

// HandleHint —— `key` resolves from adminShell.handle.* in the component (so the hint
// follows the UI language); `values` feeds interpolation for the alias hint.
export interface HandleHint { cls: string; key: string; values?: Record<string, string> }

export function handleHint(sanitized: string, current: string): HandleHint {
  const valid = isValidHandle(sanitized);
  const unchanged = sanitized === current;
  return !sanitized ? { cls: 'text-(--color-faint)', key: 'handle.enterNew' }
    : !valid ? { cls: 'text-(--color-faint)', key: 'handle.rule' }
    : unchanged ? { cls: 'text-(--color-faint)', key: 'handle.noChange' }
    : { cls: 'text-(--color-muted)', key: 'handle.aliasHint', values: { current } };
}

// canSaveHandle —— whether SaveBtn is clickable: valid + changed + not
// currently saving. Branching moved to lib so the component's complexity stays ≤ 3.
export function canSaveHandle(sanitized: string, current: string, pending: boolean): boolean {
  if (pending) return false;
  if (sanitized === current) return false;
  return isValidHandle(sanitized);
}

// pickHandle —— assembles the effective handle: override > sessionHandle > fallback to 'me'.
export function pickHandle(override: string | null, fromSession: string): string {
  return override ?? fromSession ?? 'me';
}

// commitHandle —— the PATCH call + success callback; called directly by
// HandleEditor. onSuccess lets the component hang a toast off it (lib
// doesn't depend on toast directly, to avoid a circular import).
export async function commitHandle(
  sanitized: string,
  hook: HandleHook,
  onChanged: (h: string) => void,
  onClose: () => void,
  onSuccess: (h: string) => void,
): Promise<void> {
  const next = await hook.update(sanitized);
  if (next === null) return;
  onChanged(next);
  onClose();
  onSuccess(next);
}
