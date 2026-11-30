// use-drawer-modality —— what a modal drawer must do (MWG navigation-drawer.md, the "also a sidebar"
// variant: the same <nav> is the desktop column, so it cannot be a <dialog>). While open below lg:
// the nav is role="dialog" aria-modal="true", the rest of the page is inert, focus moves to the
// drawer's close button, Esc closes it, and on close focus goes back to whatever opened it (the
// section toggle).

import { useEffect, useSyncExternalStore, type RefObject } from 'react';

const NARROW = '(max-width: 1023.98px)';

// useNarrow —— true below lg, where the sidebar is the bottom sheet. The sheet runs bottom-up, and
// its DOM must run in the same order (MWG css-layout: no column-reverse on interactive content), so
// AdminSidebar picks its order from this. The server and the first client render say false (the
// desktop column); the drawer is closed then, so the switch after hydration is never seen.
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
}

function subscribeNarrow(onChange: () => void): () => void {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function useDrawerModality(
  open: boolean, onClose: () => void,
  wrapRef: RefObject<HTMLDivElement | null>, closeRef: RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!open || !wrap || !isNarrow()) return undefined;
    return trapDrawer(wrap, closeRef.current, onClose);
  }, [open, onClose, wrapRef, closeRef]);
}

function trapDrawer(wrap: HTMLElement, closeBtn: HTMLButtonElement | null, onClose: () => void) {
  const back = focusedElement();
  const release = makeInert(outsideOf(wrap));
  const unrole = actAsDialog(wrap.querySelector('nav'));
  closeBtn?.focus();
  const onKey = (e: KeyboardEvent) => escapeCloses(e, onClose);
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('keydown', onKey);
    unrole();
    release();
    back?.focus();
  };
}

// actAsDialog —— while it is an open drawer, the sidebar <nav> is exposed as a modal dialog (it keeps
// its aria-label as the dialog's name); closed, or as the desktop column, it is a plain nav again.
function actAsDialog(nav: HTMLElement | null): () => void {
  nav?.setAttribute('role', 'dialog');
  nav?.setAttribute('aria-modal', 'true');
  return () => {
    nav?.removeAttribute('role');
    nav?.removeAttribute('aria-modal');
  };
}

function focusedElement(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement ? el : null;
}

// The drawer exists below lg (64rem); a phone rotated to desktop width keeps a plain column.
function isNarrow(): boolean {
  return window.matchMedia(NARROW).matches;
}

function escapeCloses(e: KeyboardEvent, onClose: () => void) {
  if (e.key === 'Escape') onClose();
}

// outsideOf —— every element beside `el` or beside one of its ancestors, up to <body>: the whole
// page except `el`'s own branch.
function outsideOf(el: HTMLElement): Element[] {
  const out: Element[] = [];
  let n: HTMLElement | null = el;
  while (n && n !== document.body) {
    out.push(...siblingsOf(n));
    n = n.parentElement;
  }
  return out;
}

function siblingsOf(n: HTMLElement): Element[] {
  const parent = n.parentElement;
  return parent ? [...parent.children].filter((s) => s !== n) : [];
}

// makeInert —— inert the given elements; the returned function undoes only what this call set, so
// an element that was inert already stays inert.
function makeInert(els: Element[]): () => void {
  const fresh = els.filter((e): e is HTMLElement => e instanceof HTMLElement && !e.inert);
  fresh.forEach((e) => { e.inert = true; });
  return () => fresh.forEach((e) => { e.inert = false; });
}
