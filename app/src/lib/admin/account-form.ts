// account-form —— pure-function helpers for the /admin/account form: what blocks a save + inline
// hint copy. Split out of AccountSection.tsx because the presentation layer must not contain `if`
// chains + cyclo > 3.
//
// Save buttons stay pressable (MWG forms: don't disable a submit to block validation). Each *Checks
// list is the form's rules in reading order; the first one that fails names its message key (under
// adminIntegrations.required) and the field to focus. Busy (`pending`) still disables the button:
// that only stops a double post.

// FieldCheck —— one rule: its message key, the field's testid, and whether it fails now.
export interface FieldCheck { key: string; testid: string; value: string; failed: boolean }

export function fullNameChecks(raw: string, initial: string): FieldCheck[] {
  const trimmed = raw.trim();
  return [
    check('fullName', 'account-full-name-input', raw, trimmed === ''),
    check('nameUnchanged', 'account-full-name-input', raw, trimmed === initial),
  ];
}

// emailChecks —— changing the email requires typing it twice.
//
// Changing the password already requires two entries (`account-password-confirm`),
// but the equally dangerous email change on the same panel did not require it —
// that inconsistency was itself a defect. The email column is both **sign-in
// identity** and **recovery channel** (recovery reads it directly as the
// recipient); one typo removes both the key and the spare key, and since
// sessions are keyed by ownerID, the owner feels nothing at the time.
//
// When SMTP is configured, the backend also sends a confirmation email (identity
// does not move until the link is clicked); this double entry is the **only**
// protection when there is no SMTP, so both paths stay in place.
export function emailChecks(current: string, next: string, confirm: string, initial: string): FieldCheck[] {
  return [
    check('currentPassword', 'account-email-current-password', current, current === ''),
    check('newEmail', 'account-email-new', next, next === ''),
    check('emailUnchanged', 'account-email-new', next, next === initial),
    check('confirmEmail', 'account-email-confirm', confirm, confirm === ''),
    check('emailMismatch', 'account-email-confirm', confirm, next !== confirm),
  ];
}

function check(key: string, testid: string, value: string, failed: boolean): FieldCheck {
  return { key, testid, value, failed };
}

// emailHintMessage —— speaks up when the two entries don't match. Returns a message
// KEY (resolved via t() in the component) or '' when there's nothing to say yet. Like the
// password hint, it waits until the owner left the confirm field or pressed save (`touched`).
export function emailHintMessage(next: string, confirm: string, touched: boolean): string {
  return !touched || confirm === '' || next === confirm ? '' : 'emailMismatch';
}

// HINT_FIELD —— which field each blur-time hint is about.
const HINT_FIELD: Record<string, string> = {
  emailMismatch: 'confirm', pwTooShort: 'new', pwMismatch: 'confirm',
};

// hintLink —— the field's aria props for a blur-time hint: while the hint `key` is about `field`,
// the field is aria-invalid and lists the hint's id in aria-describedby (MWG
// validate-input-after-interaction: the hint is listed only while it shows).
export function hintLink(key: string, field: string, hintId: string): { invalid: boolean; describedBy?: string } {
  const on = HINT_FIELD[key] === field;
  return { invalid: on, describedBy: on ? hintId : undefined };
}

// hintField —— the field a hint is about ('new' / 'confirm'), '' for no hint.
export function hintField(key: string): string {
  return HINT_FIELD[key] ?? '';
}

// HINT_SAYS —— the save rule each blur-time hint already says in words.
const HINT_SAYS: Record<string, string> = {
  passwordShort: 'pwTooShort', passwordMismatch: 'pwMismatch', emailMismatch: 'emailMismatch',
};

// pressReason —— the save reason's key, or '' when the hint on the same field already says it:
// the focused field lists both lines, and one reason must be read once.
export function pressReason(missing: { key: string } | null, hintKey: string): string {
  const key = missing === null ? '' : missing.key;
  return HINT_SAYS[key] === hintKey ? '' : key;
}

// keyText —— a message key's text, '' for no key.
export function keyText(t: (key: string) => string, key: string): string {
  return key === '' ? '' : t(key);
}

// emailSaveOutcome —— which of three things a saved email change did: switched now; pending with
// its confirmation already sent; or pending with the confirmation still on its way. "Sent" is said
// only once the mail went out.
export function emailSaveOutcome(
  saved: { pending: string; mailSent: boolean },
): 'updated' | 'sent' | 'queued' {
  if (saved.pending === '') return 'updated';
  return saved.mailSent ? 'sent' : 'queued';
}

export function passwordChecks(current: string, next: string, confirm: string): FieldCheck[] {
  return [
    check('currentPassword', 'account-password-current', current, current === ''),
    check('newPassword', 'account-password-new', next, next === ''),
    check('passwordShort', 'account-password-new', next, next.length < 12),
    check('confirmPassword', 'account-password-confirm', confirm, confirm === ''),
    check('passwordMismatch', 'account-password-confirm', confirm, next !== confirm),
  ];
}

// passwordHintMessage —— returns a message KEY (resolved via t() in the component) or ''. Nothing
// shows until the owner has left the new-password field or pressed save (`touched`): "too short"
// from the first keystroke is an error for a value still being typed (MWG forms).
export function passwordHintMessage(next: string, confirm: string, touched: boolean): string {
  return touched ? pairHint(next, confirm) : '';
}

function pairHint(next: string, confirm: string): string {
  if (next === '') return '';
  if (next.length < 12) return 'pwTooShort';
  return confirm !== '' && next !== confirm ? 'pwMismatch' : '';
}

export interface RecoveryRowView {
  detailKey: string;
  noteKey: string;
}

// recoveryRowView —— display data for the recovery phrase row. Recovery is sent by
// email, so it needs a verified SMTP supplier first (#112/#122's mail-sender is
// that supplier); unverified → greyed state + prompt to configure Suppliers.
//
// Warning: this copy used to say the opposite thing: it read "generation not
// built yet", while the `/account/recovery` and `/recover` routes were
// **already implemented** (routes/admin/account.go:33 + claim.go:74,
// recovery-phrase.spec.ts runs). A backwards message like that kept the owner
// from using the one feature that could save them — and after a typo in the
// email, the recovery phrase is exactly that escape route ([[names-that-lie]]).
// Before changing this line, confirm the button-side behavior first — don't let
// the copy and the code diverge again.
export function recoveryRowView(mailConnected: boolean): RecoveryRowView {
  return mailConnected
    ? { detailKey: 'recoveryDetailReady', noteKey: 'recoveryNoteReady' }
    : { detailKey: 'recoveryDetailNeedsMail', noteKey: 'recoveryNoteNeedsMail' };
}
