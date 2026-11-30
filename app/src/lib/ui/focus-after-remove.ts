// useFocusAfterRemove —— when a row leaves a list because the owner removed it, focus moves to the same
// control in the next row; with no next row, the previous row; with neither, the section heading
// (MWG html.md: keep focus when the focused element is removed). Never <body>.
//
// Markup, the one mechanism every list uses:
//   · each row element carries `data-row="<list name>"`; the rows of one list share the name and are
//     taken in document order, so wrappers between them (a tree grid's cells) do not matter
//   · the row's remove control carries `data-remove` (ConfirmDelete has it built in, on the trigger
//     and on the question that replaces it)
//
// Use: put `ref` on an element inside the row (usually the remove control) and call `arm()` when the
// remove starts. The hook's component must unmount with the row: on that unmount, if focus dropped
// to <body> and the row is gone, it acts. A failed remove keeps the row, so nothing moves.

import { useEffect, useRef } from 'react';

const REMOVE = '[data-remove]';

export function useFocusAfterRemove<T extends HTMLElement = HTMLButtonElement>() {
  const ref = useRef<T>(null);
  const plan = useRef<() => void>(noop);
  useEffect(() => {
    const armed = plan;
    return () => armed.current();
  }, []);
  // done —— the row stays but leaves the to-do set (a request closed in place): act on the control's
  // own unmount, not only the row's.
  const arm = (done = false) => {
    plan.current = planFocusAfterRemove(ref.current, done);
  };
  return { ref, arm };
}

// planFocusAfterRemove —— decided while the row is still in the DOM; run once it has gone.
// "The same control" is the row's n-th `data-remove` (a row may hold two, e.g. rotate and delete).
export function planFocusAfterRemove(from: HTMLElement | null, done = false): () => void {
  const row = from?.closest<HTMLElement>('[data-row]') ?? null;
  const nth = removeControls(row).indexOf(from?.closest<HTMLElement>(REMOVE) ?? null);
  const peers = peerRows(row);
  const at = peers.indexOf(row);
  // The nearest row after, then before, that still has the control: a row left in place without it
  // (a revoked key) is skipped, so focus reaches the next live row, not the heading.
  const targets = [...peers.slice(at + 1), ...peers.slice(0, Math.max(at, 0)).reverse()].map((r) => removeControl(r, nth));
  const heading = headingBefore(row);
  // A row still in the page was not removed (the remove failed, or only the control unmounted).
  const removed = () => done || !connected(row);
  return () => focusIfDropped(removed() ? [...targets, heading, sectionHeading()].find(connected) : undefined);
}

function peerRows(row: HTMLElement | null): (HTMLElement | null)[] {
  const name = CSS.escape(row?.dataset.row ?? '');
  return row === null ? [] : [...document.querySelectorAll<HTMLElement>(`[data-row="${name}"]`)];
}

function removeControls(row: Element | null | undefined): (HTMLElement | null)[] {
  return [...(row?.querySelectorAll<HTMLElement>(REMOVE) ?? [])];
}

function removeControl(row: Element | null | undefined, nth: number): HTMLElement | null {
  const all = removeControls(row);
  return all[nth] ?? all[0] ?? null;
}

function sectionHeading(): HTMLElement | null {
  return document.querySelector<HTMLElement>('main h1');
}

function connected(el: HTMLElement | null): el is HTMLElement {
  return el?.isConnected === true;
}

// headingBefore —— the last h1–h3 before the row that is not inside a row: the list's panel or
// section heading. It gets tabIndex=-1 so it can hold focus without joining the Tab order.
function headingBefore(row: HTMLElement | null): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>('main h1, main h2, main h3')];
  return all.filter((h) => precedes(h, row) && h.closest('[data-row]') === null).pop() ?? null;
}

function precedes(h: HTMLElement, row: HTMLElement | null): boolean {
  return row !== null && (h.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

function focusIfDropped(el: HTMLElement | undefined): void {
  const dropped = document.activeElement === null || document.activeElement === document.body;
  dropped && el && focusHeld(el);
}

function focusHeld(el: HTMLElement): void {
  el.matches('h1, h2, h3') && el.setAttribute('tabindex', '-1');
  el.focus();
  el.scrollIntoView({ block: 'nearest' });
}

function noop(): void {}
