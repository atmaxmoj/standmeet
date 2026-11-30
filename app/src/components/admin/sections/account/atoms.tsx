// atoms — small pieces shared by the three forms on /admin/account.
//
// Split out of AccountSection.tsx because the email block grew into its own file
// (changing email now has a confirm field + pending row + cancel), and it shares
// these three pieces with the full-name and password blocks. Leaving them in
// AccountSection and having EmailBlock import from there would create a cycle.

'use client';

import { useId, type ReactNode } from 'react';

import { SecretInput } from '@/components/atoms/SecretInput';
import { hintField } from '@/lib/admin/account-form';
import { announceFieldError } from '@/lib/ui/announce';
import { usePending } from '@/lib/ui/use-pending';

// AcctBlock —— like the page Block but WITHOUT its section border-t. The account
// fields already separate with their own input underlines, so the extra divider
// (only the 2nd block in a card picked it up — e.g. above "email") read redundant.
export function AcctBlock(
  { title, blurb, children, testid }:
  { title?: string; blurb?: string; children: ReactNode; testid?: string },
) {
  // No title when the card above already names the block (one name, said once).
  return (
    // testid is on the section, **wrapping the blurb** — "what this block says"
    // includes that copy, and the copy is the only place that states "changing
    // email moves the recovery channel too." Put it on an inner element instead
    // and assertions can't see it, and unseen looks identical to unwritten.
    <section className="sg-panel" data-testid={testid}>
      {title ? <h2 className="font-serif text-(--color-ink) text-lead font-medium tracking-[-0.012em]">{title}</h2> : null}
      {blurb ? (
        <p className="font-serif text-small text-(--color-muted)">{blurb}</p>
      ) : null}
      <div className="sg-panel">{children}</div>
    </section>
  );
}

interface PasswordFieldProps {
  testid: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  // autoComplete —— the password manager's hint: the current password by default, a new one when
  // the field sets it (MWG forms: never switch autocomplete off on a password).
  autoComplete?: 'current-password' | 'new-password';
  // invalid / describedBy —— a blur-time hint about this field is showing (hintLink).
  invalid?: boolean;
  describedBy?: string;
  // children —— right under the input (the reason a save refused it).
  children?: ReactNode;
}

export function PasswordField({
  testid, value, onChange, label, autoComplete = 'current-password', invalid = false, describedBy, children,
}: PasswordFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {label}
      </label>
      {/* The field and its reason share one cell: the reason sits FieldReason's own 4px under it. */}
      <div>
        <SecretInput
          id={id}
          testid={testid} value={value} onChange={onChange} autoComplete={autoComplete}
          invalid={invalid} describedBy={describedBy}
          className="sm-field-input sm-field-lg"
        />
        {children}
      </div>
    </div>
  );
}

// TextField —— a one-line field with its name above it (a placeholder alone vanished on typing).
// after —— right under the field (the reason a save refused it).
export function TextField(
  { label, children, after }: { label: string; children: (id: string) => ReactNode; after?: ReactNode },
) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 flex-1 min-w-0">
      <label htmlFor={id} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {label}
      </label>
      <div>
        {children(id)}
        {after}
      </div>
    </div>
  );
}

// HintLine —— the blur-time hint ("too short" / "doesn't match"). Always mounted and NOT live: the
// field it is about lists it in aria-describedby, and sayHint reads a newly shown hint once.
export function HintLine({ id, text }: { id: string; text: string }) {
  return <p id={id} className="sm-status-line mono text-meta text-(--color-accent)">{text}</p>;
}

// sayHint —— on leaving a field: a hint that appears now is said once, "label: hint", through the
// page announcer on the field it is about (MWG accessible-error-announcement). A hint already
// showing is not said again. prefix + hintField(key) is that field's testid.
export function sayHint(prefix: string, key: string, shown: string, text: (k: string) => string): void {
  const field = document.querySelector<HTMLElement>(`[data-testid="${prefix}-${hintField(key)}"]`);
  const fresh = key !== shown ? field : null;
  fresh && announceFieldError(fresh, text(key));
}

interface SaveBtnProps {
  testid: string;
  busy?: boolean;
  label: string;
  onClick: () => unknown;
}

// SaveBtn —— pending, not disabled (lib/ui/use-pending): aria-busy while the account write runs
// (the hook's flag, or the promise onClick returns), and a repeat press meanwhile is ignored.
export function SaveBtn({ testid, busy, label, onClick }: SaveBtnProps) {
  const pending = usePending(busy);
  return (
    <button
      type="button"
      {...pending.props(onClick)}
      data-testid={testid}
      className="sm-pending sm-hit shrink-0 sm-btn sm-btn-solid sm-btn-sm"
    >
      {label}
    </button>
  );
}
