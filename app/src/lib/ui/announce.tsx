// announce —— one polite live region for the admin pages (MWG accessible-error-announcement,
// `announceError`). A field error is read when focus moves INTO the field; a field that already
// has focus (Enter pressed in it) gets no focus move, so nothing would be read. Such an error is
// written here instead, "label: reason", a moment later so it does not talk over the field.
// The region is mounted once (AdminShell) and always present; FieldReason itself is not live.
// A modal <dialog> (ModalShell, showModal) makes the page behind it inert, and an inert live region
// is not read, so each modal carries its own region (`inDialog`); a field in a dialog uses that one.

'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';

const REGION_ID = 'page-announcer';
const DELAY_MS = 500;
let timer: ReturnType<typeof setTimeout> | undefined;

export function Announcer({ inDialog = false }: { inDialog?: boolean }) {
  return inDialog
    ? <div data-announcer="" aria-live="polite" className="sr-only" data-testid="dialog-announcer" />
    : <div id={REGION_ID} aria-live="polite" className="sr-only" data-testid="page-announcer" />;
}

// The last field announced, and the region it went to: only that field's fix clears the region.
let last: { field: HTMLElement; empty: () => void } | null = null;

// announceFieldError —— "label: reason" for the field into the region (cleared first, so the same
// sentence twice is read twice).
export function announceFieldError(field: HTMLElement, reason: string): void {
  const region = field.closest('dialog')?.querySelector('[data-announcer]') ?? document.getElementById(REGION_ID);
  clearTimeout(timer);
  region?.replaceChildren();
  last = { field, empty: () => region?.replaceChildren() };
  const label = labelOf(field);
  timer = setTimeout(() => region?.replaceChildren(label === '' ? reason : `${label}: ${reason}`), DELAY_MS);
}

// focusOrSay —— after a failed press: move focus into the field, which reads its reason line through
// aria-describedby. A field that already has focus (Enter pressed in it) is not re-entered, so its
// reason (the text of reasonId) goes to the announcer instead. Either way it is read once.
export function focusOrSay(field: HTMLElement | null, reasonId: string): void {
  const had = field !== null && document.activeElement === field;
  field?.focus();
  had && announceFieldError(field, document.getElementById(reasonId)?.textContent ?? '');
}

// usePointAt —— point(ref): focusOrSay on that field after the render that wrote its reason, so the
// description is in the page when focus reads it.
export function usePointAt(reasonId: string): (ref: RefObject<HTMLElement | null>) => void {
  const [at, setAt] = useState<{ ref: RefObject<HTMLElement | null> } | null>(null);
  useEffect(() => { at && focusOrSay(at.ref.current, reasonId); }, [at, reasonId]);
  return useCallback((ref: RefObject<HTMLElement | null>) => setAt({ ref }), []);
}

// clearFieldAnnouncement —— the field was fixed, or its form went away: its announcement (pending
// or said) leaves the region, so it is not found later when reading the page (MWG). Another
// field's announcement stays.
export function clearFieldAnnouncement(field: HTMLElement | null): void {
  if (last?.field !== field) return;
  clearTimeout(timer);
  last.empty();
  last = null;
}

// labelOf —— the field's name as a screen reader reads it: its <label>, else aria-labelledby, else
// aria-label. Text a label hides from the reader (aria-hidden) is left out.
function labelOf(field: HTMLElement): string {
  const byLabel = field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement
    ? field.labels?.[0]
    : undefined;
  const ids = (field.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter((id) => id !== '');
  const byIds = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
  const nodes = byLabel ? [byLabel] : byIds;
  const text = nodes.map(spokenText).join(' ').trim();
  return text === '' ? (field.getAttribute('aria-label') ?? '') : text;
}

function spokenText(node: HTMLElement): string {
  const copy = node.cloneNode(true);
  const el = copy instanceof HTMLElement ? copy : node;
  el.querySelectorAll('[aria-hidden="true"], input, select, textarea').forEach((n) => n.remove());
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}
