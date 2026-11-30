// PasswordBlock —— the change-password piece on /admin/account (split out of AccountSection).
//
// The blur-time hint ("too short" / "doesn't match") lives in an always-mounted, non-live line.
// While it shows, the field it is about is aria-invalid and lists the hint in aria-describedby
// (MWG validate-input-after-interaction); a hint that appears on leaving a field is said once
// through the page announcer (sayHint). A save reason the hint already says is not written twice.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { AcctBlock, HintLine, PasswordField, SaveBtn, sayHint } from '@/components/admin/sections/account/atoms';
import { reasonAria, useWrongPassword } from '@/components/admin/sections/field-error';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { hintLink, keyText, passwordChecks, passwordHintMessage, pressReason } from '@/lib/admin/account-form';
import type { AccountHook } from '@/lib/admin/use-account';
import { useToast } from '@/lib/ui/toast';

const PASSWORD_REASON_ID = 'account-password-reason';
const PASSWORD_HINT_ID = 'account-password-hint';

export function PasswordBlock({ hook }: { hook: AccountHook }) {
  const t = useTranslations('adminShell.account');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  // touched —— the owner left a new-password field or pressed save; the hint waits for it.
  const [touched, setTouched] = useState(false);
  const toast = useToast();
  const td = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(PASSWORD_REASON_ID);
  const hintKey = passwordHintMessage(next, confirm, touched);
  const reasonKey = pressReason(missing, hintKey);
  // A wrong current password is said under that field, which takes focus (not the login redirect).
  const pwErr = useWrongPassword('account-password-current', current);
  const save = () => void runSavePassword(hook, { current, next, take: pwErr.take },
    () => { setCurrent(''); setNext(''); setConfirm(''); setTouched(false); }, toast, t('passwordUpdated'));
  return (
    <AcctBlock title={t('password')} blurb={t('passwordBlurb')}>
      <PasswordField testid="account-password-current"
        value={current} onChange={setCurrent} label={t('currentPassword')} {...reasonAria(pwErr)}>
        <FieldReason id={pwErr.reasonId} text={pwErr.reason} />
      </PasswordField>
      {/* Blur bubbles as focusout: leaving either new-password field shows the hint. */}
      <div className="sg-panel" onBlur={() => {
        setTouched(true);
        sayHint('account-password', passwordHintMessage(next, confirm, true), hintKey, t);
      }}>
        <PasswordField testid="account-password-new" autoComplete="new-password"
          value={next} onChange={setNext} label={t('newPassword')}
          {...hintLink(hintKey, 'new', PASSWORD_HINT_ID)} />
        <PasswordField testid="account-password-confirm" autoComplete="new-password"
          value={confirm} onChange={setConfirm} label={t('confirmPassword')}
          {...hintLink(hintKey, 'confirm', PASSWORD_HINT_ID)} />
      </div>
      <HintLine id={PASSWORD_HINT_ID} text={keyText(t, hintKey)} />
      <div className="flex items-baseline justify-end">
        <SaveBtn
          testid="account-password-save"
          busy={hook.pending}
          label={t('savePassword')}
          onClick={() => { setTouched(true); gate(passwordChecks(current, next, confirm), save); }}
        />
      </div>
      {/* Why a save press did nothing; the flagged field lists this id in aria-describedby. Not live:
          focus moving into that field reads it once. */}
      <p id={PASSWORD_REASON_ID} className="mono text-meta text-(--color-accent)" data-testid={PASSWORD_REASON_ID}>
        {keyText(td, reasonKey)}
      </p>
    </AcctBlock>
  );
}

async function runSavePassword(
  hook: AccountHook, input: { current: string; next: string; take: (e: unknown) => boolean },
  clear: () => void, toast: { success: (m: string) => void }, msg: string,
): Promise<void> {
  const ok = await hook.updatePassword(input.current, input.next, input.take);
  ok && finishPasswordSave(clear, toast, msg);
}

function finishPasswordSave(
  clear: () => void, toast: { success: (m: string) => void }, msg: string,
): void {
  clear();
  toast.success(msg);
}
