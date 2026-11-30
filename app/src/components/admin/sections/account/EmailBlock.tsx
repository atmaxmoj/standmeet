// EmailBlock — the change-email piece on /admin/account.
//
// It's thicker than the other two blocks because changing email isn't a one-field change:
// the email column is both **login identity** and **where the recovery phrase is sent**,
// so changing it moves both at once. That's why three things live only here —
//   1. Type it twice (password change already required this; this equally dangerous field
//      on the same panel didn't — that was a bug)
//   2. A pending-confirmation row (with SMTP configured the backend sends a confirmation
//      email and holds identity — invisible, and the owner will think it already happened)
//   3. Cancel (backing out also kills the link inside that confirmation email)
//
// The blurb has to state the consequences in full. It used to just say "Your login
// identity.", missing the second half.

'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import {
  AcctBlock, HintLine, PasswordField, SaveBtn, sayHint, TextField,
} from '@/components/admin/sections/account/atoms';
import { reasonAria, useFieldError, useWrongPassword } from '@/components/admin/sections/field-error';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import {
  emailChecks, emailHintMessage, emailSaveOutcome, hintLink, keyText, pressReason,
} from '@/lib/admin/account-form';
import type { AccountHook, EmailChangeResult } from '@/lib/admin/use-account';
import { useRefocusOnChange } from '@/lib/ui/refocus-on-change';
import { useToast } from '@/lib/ui/toast';

interface EmailBlockProps {
  hook: AccountHook;
  initialValue: string;
  // pending — **passed in from session, not stored here.**
  //
  // The first version kept it in useState, so: save succeeds → hook calls
  // sessionStore.reset() → session goes back to loading → the parent skips rendering
  // this block until ready → EmailBlock unmounts and remounts → useState recomputes its
  // initial value (session hasn't come back yet, so it's empty) → the pending row
  // **doesn't appear**. The backend already wrote pending and sent the mail, but the
  // screen shows nothing.
  //
  // This is exactly "a fact belongs to whoever produces it; elsewhere only queries it,
  // never stores a copy": pending lives in the owners table, this component should only
  // display it. The moment you keep a second copy there are two truths, and they diverge
  // at the worst possible time.
  pending: string;
  // pendingMail —— the confirmation mail's state (sending / sent / failed; '' = unknown), from the
  // session for the same reason as pending.
  pendingMail: string;
}

// EMAIL_REASON_ID —— the block's reason line; the flagged field lists it in aria-describedby.
const EMAIL_REASON_ID = 'account-email-reason';

export function EmailBlock({ hook, initialValue, pending, pendingMail }: EmailBlockProps) {
  const t = useTranslations('adminShell.account');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState(initialValue);
  const [confirm, setConfirm] = useState('');
  // touched —— the owner left the confirm field or pressed save; the mismatch hint waits for it.
  const [touched, setTouched] = useState(false);
  const toast = useToast();
  const td = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(EMAIL_REASON_ID);
  const hintKey = emailHintMessage(next, confirm, touched);
  // A wrong current password, or an email another account uses: said under that field, which
  // takes focus (a wrong password is not a reason to send the owner to /login).
  const pwErr = useWrongPassword('account-email-current-password', current);
  const emailErr = useFieldError('email', 'account-email-new', next);
  const save = (): void => {
    const take = (e: unknown) => pwErr.take(e) || emailErr.take(e);
    void runSaveEmail(hook, { current, next, take }, { setCurrent, setConfirm }, toast,
      (saved) => emailSavedMessage(saved, t));
  };
  const onSave = () => { setTouched(true); gate(emailChecks(current, next, confirm, initialValue), save); };
  // The pending row's cancel leaves with its row: focus goes to the first field, never <body>.
  const panel = useRef<HTMLDivElement>(null);
  useRefocusOnChange(pending, () => panel.current?.querySelector('input'));
  return (
    // The blurb states the consequences in full: the email column is both the login
    // identity and the recovery recipient, and both only move once (with mail) the new
    // address confirms. Kept accurate in-catalog ([[names-that-lie]]).
    <AcctBlock title={t('email')} testid="account-email-block" blurb={t('emailBlurb')}>
      <div className="sg-panel" ref={panel}>
        <PendingEmailRow
          pending={pending} mail={pendingMail}
          onCancel={() => runCancelEmail(hook, toast, t('emailCancelled'))}
        />
        <PasswordField
          testid="account-email-current-password"
          value={current} onChange={setCurrent} label={t('currentPassword')} {...reasonAria(pwErr)}
        >
          <FieldReason id={pwErr.reasonId} text={pwErr.reason} />
        </PasswordField>
        <EmailField
          testid="account-email-new" value={next} onChange={setNext}
          placeholder={t('emailPlaceholder')} label={t('newEmailLabel')} {...reasonAria(emailErr)}
          after={<FieldReason id={emailErr.reasonId} text={emailErr.reason} />}
        />
        <div className="flex items-end gap-3">
          <EmailField
            testid="account-email-confirm" value={confirm} onChange={setConfirm}
            placeholder={t('emailConfirmPlaceholder')} label={t('confirmEmailLabel')}
            onBlur={() => { setTouched(true); sayHint('account-email', emailHintMessage(next, confirm, true), hintKey, t); }}
            {...hintLink(hintKey, 'confirm', EMAIL_HINT_ID)}
          />
          <SaveBtn testid="account-email-save" busy={hook.pending} label={t('saveEmail')}
            onClick={onSave} />
        </div>
        <HintLine id={EMAIL_HINT_ID} text={keyText(t, hintKey)} />
        {/* Not live: focus moving into the flagged field reads it once. */}
        <p id={EMAIL_REASON_ID} className="sm-status-line mono text-meta text-(--color-accent)" data-testid="account-email-reason">
          {keyText(td, pressReason(missing, hintKey))}
        </p>
      </div>
    </AcctBlock>
  );
}

// EmailField —— `invalid` / `describedBy` come from hintLink while the mismatch hint is about it.
function EmailField(
  { testid, value, onChange, placeholder, label, onBlur, invalid = false, describedBy, after }:
  {
    testid: string; value: string; onChange: (v: string) => void; placeholder: string; label: string;
    onBlur?: () => void; invalid?: boolean; describedBy?: string; after?: ReactNode;
  },
) {
  return (
    <TextField label={label} after={after}>
      {(id) => (
        <input
          id={id}
          type="email" value={value} spellCheck={false} autoComplete="email"
          autoCapitalize="none" autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          data-testid={testid}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="sm-field-input sm-field-lg flex-1 min-w-0"
        />
      )}
    </TextField>
  );
}

// EMAIL_HINT_ID —— the mismatch hint's line (HintLine: not live; sayHint reads it once on blur).
const EMAIL_HINT_ID = 'account-email-hint';

// PendingEmailRow — the pending-confirmation row. **An invisible pending state means the
// owner doesn't know whether the click they just made took effect**, so they'll think it
// finished and retire the old address.
function PendingEmailRow(
  { pending, mail, onCancel }: { pending: string; mail: string; onCancel: () => unknown },
) {
  const t = useTranslations('adminShell.account');
  return pending === '' ? null : (
    <div
      data-testid="account-email-pending"
      className="sg-rule is-accent flex items-baseline justify-between gap-3"
    >
      <span className="font-serif text-small text-(--color-muted)">
        {t('pendingEmailNote', { pending })}
        <PendingMailState mail={mail} />
      </span>
      <SaveBtn
        testid="account-email-pending-cancel" label={t('cancel')}
        onClick={onCancel}
      />
    </div>
  );
}

// emailSavedMessage —— three outcomes, three sentences: switched now; confirmation sent; or
// confirmation queued ("sent" is said only once the mail went out).
function emailSavedMessage(
  saved: EmailChangeResult, t: ReturnType<typeof useTranslations<'adminShell.account'>>,
): string {
  const messages = {
    updated: () => t('emailUpdated', { email: saved.email }),
    sent: () => t('emailConfirmSent', { pending: saved.pending }),
    queued: () => t('emailConfirmQueued', { pending: saved.pending }),
  };
  return messages[emailSaveOutcome(saved)]();
}

interface EmailSaveSetters {
  setCurrent: (v: string) => void;
  setConfirm: (v: string) => void;
}

async function runSaveEmail(
  hook: AccountHook, input: { current: string; next: string; take: (e: unknown) => boolean },
  set: EmailSaveSetters, toast: { success: (m: string) => void },
  msg: (saved: EmailChangeResult) => string,
): Promise<void> {
  const saved = await hook.updateEmail(input.current, input.next, input.take);
  saved && finishEmailSave(set, toast, msg(saved));
}

// finishEmailSave — the two outcomes need two different messages (the caller picks which):
// "Email updated" is a lie when only a confirmation email went out, and the owner will
// retire the old address on the strength of that lie.
//
// Only clears the inputs, doesn't touch pending: that row's value comes from session, and
// the hook has already reset session.
function finishEmailSave(
  set: EmailSaveSetters,
  toast: { success: (m: string) => void },
  message: string,
): void {
  set.setCurrent('');
  set.setConfirm('');
  toast.success(message);
}

async function runCancelEmail(
  hook: AccountHook, toast: { success: (m: string) => void }, message: string,
): Promise<void> {
  const email = await hook.cancelEmailChange();
  email && toast.success(message);
}

// PendingEmailRow's mail chip: whether the confirmation actually went out. The same three words
// as an access request's approval mail. (Last in the file: it reads another namespace.)
function PendingMailState({ mail }: { mail: string }) {
  const t = useTranslations('adminAccess');
  const label: Record<string, string> = {
    sending: t('requests.mail.sending'),
    sent: t('requests.mail.sent'),
    failed: t('requests.mail.failed'),
  };
  return label[mail] === undefined ? null : (
    <span className="mono text-meta ml-2" data-testid="account-email-pending-mail" data-state={mail}>
      {label[mail]}
    </span>
  );
}
