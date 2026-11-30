// use-account —— owner self-service management of account fields. Three PATCH endpoints:
//   PATCH /api/admin/account/full-name    { full_name }
//   PATCH /api/admin/account/email        { current_password, new_email }
//   PATCH /api/admin/account/password     { current_password, new_password }
//
// After a write, sessionStore.refresh() pulls /me back; the admin sidebar /
// public URL and other places that read the session pick up the new value automatically on their next access.

import { useCallback, useState } from 'react';

import { z } from 'zod';

import { sessionStore } from '@/lib/admin/use-admin-session';
import { adminAPI, MailReceiptSchema } from '@/lib/api/admin';
import { useErrorText } from '@/lib/ui/error-text';

const FullNameRespSchema = z.object({ full_name: z.string() });
// EmailRespSchema —— the receipt must say clearly **what happened**:
// pending_email non-empty = a confirmation email was sent, identity hasn't
// moved; empty = changed on the spot. The two copy strings on the UI differ,
// and a receipt that can't tell them apart would leave the owner thinking
// the change had already gone through (non-unique signal).
// pending_email is optional: the backend has omitempty, so this field simply
// doesn't appear when there's nothing pending — `.optional()` rather than
// `.default('')`, because "absent" and "empty string" mean the same thing
// here, but the schema has to tolerate the field being absent ([[zod-unknown-is-not-optional]]).
const EmailRespSchema = z.object({
  email: z.string(),
  pending_email: z.string().optional(),
  // mail —— the confirmation mail's receipt when pending: "sent" only once it went out.
  mail: MailReceiptSchema.optional(),
});

// EmailChangeResult —— the outcome of one email change. pending non-empty = still waiting on
// confirmation of the new address; mailSent = its confirmation mail already went out (else it is
// still on its way).
export interface EmailChangeResult {
  email: string;
  pending: string;
  mailSent: boolean;
}

export interface AccountHook {
  pending: boolean;
  error: string | null;
  updateFullName: (raw: string) => Promise<string | null>;
  // take —— the block's own field errors (a wrong current password, an email already used): a
  // failure it takes is said under that field instead of the shared error toast.
  updateEmail: (currentPassword: string, newEmail: string, take?: Take) => Promise<EmailChangeResult | null>;
  cancelEmailChange: () => Promise<string | null>;
  updatePassword: (currentPassword: string, newPassword: string, take?: Take) => Promise<boolean>;
  clearError: () => void;
}

type Take = (e: unknown) => boolean;
const TAKE_NONE: Take = () => false;

export function useAccount(): AccountHook {
  const [pending, setPending] = useState(false);
  // The failure itself; said in the page's language on the way out (error-text).
  const [failure, setError] = useState<unknown>(null);
  const errText = useErrorText();
  const error = failure === null ? null : errText(failure);

  const updateFullName = useCallback(async (raw: string): Promise<string | null> => {
    return runUpdate(setPending, setError, async () => {
      const res = await adminAPI.patch('/account/full-name', { full_name: raw }, FullNameRespSchema);
      await sessionStore.getState().refresh();
      return res.full_name;
    });
  }, []);

  const updateEmail = useCallback(
    async (currentPassword: string, newEmail: string, take: Take = TAKE_NONE): Promise<EmailChangeResult | null> => {
      return runUpdate(setPending, (e) => take(e) || setError(e), async () => {
        const res = await adminAPI.patch('/account/email', {
          current_password: currentPassword, new_email: newEmail,
        }, EmailRespSchema);
        await sessionStore.getState().refresh();
        return {
          email: res.email, pending: res.pending_email ?? '', mailSent: res.mail?.state === 'sent',
        };
      });
    }, [],
  );

  const cancelEmailChange = useCallback(async (): Promise<string | null> => {
    return runUpdate(setPending, setError, async () => {
      const res = await adminAPI.post('/account/email/cancel', {}, EmailRespSchema);
      await sessionStore.getState().refresh();
      return res.email;
    });
  }, []);

  const updatePassword = useCallback(
    async (currentPassword: string, newPassword: string, take: Take = TAKE_NONE): Promise<boolean> => {
      const result = await runUpdate(setPending, (e) => take(e) || setError(e), async () => {
        await adminAPI.patchVoid('/account/password', {
          current_password: currentPassword, new_password: newPassword,
        });
        return true;
      });
      return result === true;
    }, [],
  );

  const clearError = useCallback(() => setError(null), []);
  return {
    pending, error, updateFullName, updateEmail, cancelEmailChange,
    updatePassword, clearError,
  };
}

// runUpdate —— the shared try/catch/state-machine template for the three PATCH calls.
async function runUpdate<T>(
  setPending: (b: boolean) => void,
  setError: (e: unknown) => unknown,
  fn: () => Promise<T>,
): Promise<T | null> {
  setPending(true);
  setError(null);
  try {
    return await fn();
  } catch (e) {
    setError(e);
    return null;
  } finally {
    setPending(false);
  }
}
