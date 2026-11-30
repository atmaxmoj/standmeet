// Required fields on a submit that stays pressable (MWG forms: don't disable a submit to block
// validation). A press with a required field empty runs nothing: it names the field (an i18n key the
// caller shows in an always-mounted, non-live reason line) and puts focus in it. The field it focuses is
// marked aria-invalid="true", and the reason line's id (when the caller passes one) joins the field's
// aria-describedby; both clear on the field's next input or the gate's next press (MWG forms,
// accessible-error-announcement: aria-describedby lists the error only while the field is invalid).

import { useEffect, useRef, useState } from 'react';

import { clearFieldAnnouncement, focusOrSay } from '@/lib/ui/announce';

// Required —— one required field: the message key for "fill this first", the field's testid, its
// value. `failed` replaces the emptiness test for a rule that is not "is it filled" (two entries
// that must match, a name that did not change).
export type Required = { key: string; testid: string; value: string; failed?: boolean };

export function firstMissing(fields: readonly Required[]): Required | null {
  return fields.find(fails) ?? null;
}

function fails(f: Required): boolean {
  return f.failed ?? f.value.trim() === '';
}

// useRequiredGate —— gate(fields, go): go() when every field is filled; otherwise remember the first
// empty one (missing), flag it and focus it. Typing in the missing field clears the line with its
// invalid mark (a visible reason that no longer applies reads as a second error); so does the next
// press. go's result is returned (a submit's promise, for usePendingSubmit's busy state).
// reasonId —— the id of the caller's reason line; the flagged field lists it in aria-describedby.
// The reason line is NOT a live region: focus moving into the field reads it once through
// describedby. So the flag and the focus wait for the render that wrote the line's text. A field
// that already had focus (Enter pressed in it) is not re-entered, so its "label: reason" goes to
// the page announcer instead. Either way the reason is read exactly once.
export function useRequiredGate(reasonId?: string): {
  missing: Required | null; gate: <T>(fields: readonly Required[], go: () => T) => T | undefined;
} {
  const [missing, setMissing] = useState<Required | null>(null);
  const [press, setPress] = useState<{ m: Required | null } | null>(null);
  const flagged = useRef<HTMLElement[]>([]);
  useEffect(() => {
    if (press === null) return;
    flagged.current.forEach((el) => unflag(el, reasonId));
    // An older press's listener on another field must not clear this press's line.
    const fixed = () => setMissing((now) => (now?.testid === press.m?.testid ? null : now));
    flagged.current = flagAndFocus(press.m?.testid, reasonId, fixed, true);
  }, [press, reasonId]);
  const gate = <T>(fields: readonly Required[], go: () => T): T | undefined => {
    const m = firstMissing(fields);
    setMissing(m);
    setPress({ m });
    return m === null ? go() : undefined;
  };
  return { missing, gate };
}

// focusField —— put focus in the field that needs filling and mark it invalid. A field inside a
// closed <details> is shown first. No testid (nothing missing) does nothing.
export function focusField(testid: string | undefined, reasonId?: string): void {
  flagAndFocus(testid, reasonId);
}

// flagField —— mark the field invalid and described, with focus left where it is (a failure the
// owner did not press for). It clears on the field's next input, as focusField's mark does.
export function flagField(testid: string, reasonId?: string): void {
  matched(testid).forEach((el) => flag(el, reasonId, noop));
}

function noop(): void {}

// matched —— the field as a list of zero or one, so "nothing matched" needs no branch.
function matched(testid: string | undefined): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`)).slice(0, 1);
}

// flagAndFocus —— announce: a field that already has focus gets its reason line's text through the
// announcer (focus does not move, so describedby is not read).
function flagAndFocus(
  testid: string | undefined, reasonId: string | undefined, onFix: () => void = noop, announce = false,
): HTMLElement[] {
  const els = matched(testid);
  els.forEach((el) => {
    el.closest('details')?.setAttribute('open', '');
    flag(el, reasonId, onFix);
    FOCUS[String(announce)]!(el, String(reasonId));
  });
  return els;
}

// FOCUS —— announce: focus, or say the reason when the field already had focus (focusOrSay).
const FOCUS: Record<string, (el: HTMLElement, reasonId: string) => void> = {
  true: focusOrSay,
  false: (el) => el.focus(),
};

// flag —— onFix runs with unflag on the field's next input (the gate clears its reason line).
function flag(el: HTMLElement, reasonId: string | undefined, onFix: () => void): void {
  el.setAttribute('aria-invalid', 'true');
  setDescribedBy(el, [...describedBy(el, reasonId), ...listOf(reasonId)]);
  el.addEventListener('input', () => { unflag(el, reasonId); onFix(); }, { once: true });
}

// unflag —— the field is being fixed: not invalid, not described by the reason, and its
// announcement leaves the live region (MWG: clear a fixed field's announcement so it isn't found
// later when reading the page).
function unflag(el: HTMLElement, reasonId?: string): void {
  el.setAttribute('aria-invalid', 'false');
  setDescribedBy(el, describedBy(el, reasonId));
  clearFieldAnnouncement(el);
}

// describedBy —— the field's aria-describedby ids without `drop`, so other hints stay listed.
function describedBy(el: HTMLElement, drop?: string): string[] {
  return (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id !== '' && id !== drop);
}

function setDescribedBy(el: HTMLElement, ids: string[]): void {
  return ids.length > 0
    ? el.setAttribute('aria-describedby', ids.join(' '))
    : el.removeAttribute('aria-describedby');
}

function listOf(id?: string): string[] {
  return id ? [id] : [];
}
