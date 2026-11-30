// A save the backend refused because of one field (a name, code, slug, handle or email that is
// already taken; a parent that makes a loop). The reason goes right under that field, the field is
// marked aria-invalid with the reason in its aria-describedby, and focus moves into it (MWG forms,
// accessible-error-announcement: after a failed submit, focus the invalid field so its error is
// read). A failure the owner did not press for (mark) leaves focus alone and is said through the
// page's live region instead. Any other failure goes on to the caller's usual report.
//
//   const nameErr = useFieldError('name', 'prompt-field-name', name);
//   run(nameErr.guard(create));                              // create = the API call + toast + close
//   <input data-testid="prompt-field-name" … />
//   <FieldReason id={nameErr.reasonId} text={nameErr.reason} />

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { flagField, focusField } from '@/components/admin/sections/focus-field';
import { APIError } from '@/lib/api/api-error';
import { announceFieldError, clearFieldAnnouncement } from '@/lib/ui/announce';
import { fieldOf, useErrorText, type CodeField } from '@/lib/ui/error-text';

export interface FieldError {
  reasonId: string;
  // reason —— the sentence under the field, or null. It belongs to the value it was about: an edit
  // to the field hides it (focusField clears the invalid mark on the same input).
  reason: string | null;
  // guard —— fn, except that a failure naming this field is shown here instead of thrown.
  guard: (fn: () => Promise<unknown>) => () => Promise<void>;
  // take —— the same for a caller that catches by itself: true when the failure was this field's.
  take: (e: unknown) => boolean;
  // mark —— take without moving focus, for a failure the owner did not press for (an auto-build
  // while they type elsewhere). The field is invalid and described; its "label: reason" is read
  // from the page's live region once, until the field is fixed.
  mark: (e: unknown) => boolean;
}

// Mode —— take moves focus into the field; mark leaves focus where the owner is working.
type Mode = 'take' | 'mark';
type Shown = { text: string; about: string; n: number; mode: Mode };

function fieldOfTestid(testid: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
}

// REVEAL —— flag the field for each mode and return the field whose "label: reason" the live
// region must say (null when focus moving into it reads it, or it was already said).
const REVEAL: Record<Mode, (testid: string, reasonId: string) => HTMLElement | null> = {
  // A field that already has focus (Enter pressed in it) is not re-entered, so nothing would be read.
  // A field focus moves into reads its reason through describedby: an earlier mark's sentence still
  // in the live region would say it a second time, so it leaves first (for a field that had focus,
  // announceFieldError below empties the region anyway).
  take: (testid, reasonId) => {
    const field = fieldOfTestid(testid);
    const hadFocus = field !== null && document.activeElement === field;
    clearFieldAnnouncement(field);
    focusField(testid, reasonId);
    return hadFocus ? field : null;
  },
  // A field still flagged from the last mark has had its reason said; it is said again once fixed.
  mark: (testid, reasonId) => {
    const field = fieldOfTestid(testid);
    const said = field?.getAttribute('aria-invalid') === 'true';
    flagField(testid, reasonId);
    return said ? null : field;
  },
};

// reveal —— the field after the render that wrote its reason, so the description is there when
// it is read. Returns the field it announced, or null.
function reveal(testid: string, reasonId: string, shown: Shown): HTMLElement | null {
  const spoken = REVEAL[shown.mode](testid, reasonId);
  if (spoken !== null) announceFieldError(spoken, shown.text);
  return spoken;
}

// Match —— which failures belong to the field: a CodeField (the backend code names it; the sentence
// is the code's own), or a function that returns the sentence for a failure it claims (a call site
// that knows more, e.g. a 401 on a form that asked for the current password), else null.
export type Match = CodeField | ((e: unknown) => string | null);

export function useFieldError(match: Match, testid: string, value: string): FieldError {
  const reasonId = useId();
  const errText = useErrorText();
  const [shown, setShown] = useState<Shown | null>(null);
  // The field this hook last announced: its announcement is cleared when the form goes away, so it
  // is not found later in the page's region.
  const announced = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (shown === null) return;
    announced.current = reveal(testid, reasonId, shown) ?? announced.current;
  }, [shown, testid, reasonId]);
  useEffect(() => () => clearFieldAnnouncement(announced.current), []);
  const offer = useCallback((e: unknown, mode: Mode): boolean => {
    const text = typeof match === 'function' ? match(e) : (fieldOf(e) === match ? errText(e) : null);
    if (text !== null) setShown((s) => ({ text, about: value, n: (s?.n ?? 0) + 1, mode }));
    return text !== null;
  }, [match, errText, value]);
  const take = useCallback((e: unknown) => offer(e, 'take'), [offer]);
  const mark = useCallback((e: unknown) => offer(e, 'mark'), [offer]);
  const guard = useCallback((fn: () => Promise<unknown>) => async (): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      if (!take(e)) throw e;
    }
  }, [take]);
  const reason = shown !== null && shown.about === value ? shown.text : null;
  return { reasonId, reason, guard, take, mark };
}

// useTakeFailure —— for a hook that keeps its last failure as state instead of throwing it: each
// new failure is offered to the form's fields in order; the first that claims it shows it. A
// failure that was already there when the form mounted belongs to an earlier form, not this one.
export function useTakeFailure(failure: unknown, fields: readonly FieldError[]): void {
  const latest = useRef(fields);
  latest.current = fields;
  const before = useRef(failure);
  useEffect(() => {
    if (failure === null || failure === undefined || failure === before.current) return;
    before.current = failure;
    latest.current.some((f) => f.take(failure));
  }, [failure]);
}

// joinIds —— an aria-describedby value from the ids that apply (undefined when none does).
export function joinIds(...ids: (string | undefined)[]): string | undefined {
  return ids.filter((id) => id !== undefined && id !== '').join(' ') || undefined;
}

// reasonAria —— the invalid / describedBy props for a field whose component sets them itself (so a
// re-render keeps what focusField wrote).
export function reasonAria(err: FieldError): { invalid: boolean; describedBy?: string } {
  return err.reason === null ? { invalid: false } : { invalid: true, describedBy: err.reasonId };
}

// isUnauthed —— a 401 that is still a 401 after adminAPI's silent refresh-and-retry. On a form that
// sends the current password, that means the password was wrong, not that the session ended.
export function isUnauthed(e: unknown): boolean {
  return e instanceof APIError && e.status === 401;
}

// isBadInput —— a 400 the backend sent with no specific code (its default "bad_request"), for a
// call site that knows the one thing such a 400 can mean there.
export function isBadInput(e: unknown): boolean {
  return e instanceof APIError && e.status === 400;
}

// useWrongPassword —— the current-password field of a form that sends it: a surviving 401 is
// "the current password is wrong", said under that field (never the /login redirect).
export function useWrongPassword(testid: string, value: string): FieldError {
  const t = useTranslations('adminShell.errors');
  const match = useCallback((e: unknown) => (isUnauthed(e) ? t('wrongPassword') : null), [t]);
  return useFieldError(match, testid, value);
}
