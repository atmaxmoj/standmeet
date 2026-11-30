// toast —— global notifications.
//
// Design language: fixed bottom-right, cream paper background, ink border, success uses muted,
// error uses the vermillion accent. No dependencies, plain React Context + setTimeout.
//
// Usage:
//   const toast = useToast();
//   toast.success('Handle updated');
//   toast.success('Moved to the trash', { label: 'restore', onClick: restore });
//   toast.error('Domain verify failed');
//
// Behaviour (modern-web-guidance persistent-toast-notifications):
//   - An error stays until the owner closes it. Success and info leave after a while, but not while
//     focus is inside the toaster or the pointer is over it.
//   - Every toast has a close button. An optional action (an undo) closes the toast when pressed.
//   - The container is one named region. One polite live region inside it reads only the message
//     text, so the button names are never read as part of the message. The region and its live
//     region are always mounted; only their text changes.
//   - While a modal <dialog> is open the page behind it is inert, so a toast there could not be read
//     or clicked. A toast fired then waits, and shows when the last modal closes. (An error that
//     belongs to the modal's own form is shown inline in the modal, not as a toast.)
//
// The whole app wraps <ToastProvider> once in the root layout, and mounts one <Toaster /> render area.

'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';

import { revealFocused } from '@/lib/ui/focus-clear';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
  action?: ToastAction;
}

interface ToastAPI {
  success: (text: string, action?: ToastAction) => void;
  error: (text: string) => void;
  info: (text: string, action?: ToastAction) => void;
}

interface ToastState {
  items: readonly ToastItem[];
  // held —— toasts fired while a modal is open, waiting for it to close.
  held: readonly ToastItem[];
  // announce —— the text the live region reads for the newest toast.
  announce: string;
  dismiss: (id: number) => void;
}

const ToastCtx = createContext<ToastAPI | null>(null);
const ToastListCtx = createContext<ToastState>({ items: [], held: [], announce: '', dismiss: () => undefined });

const TTL_MS = 4_000;
// A toast with an action stays longer: the owner needs time to reach the button.
const ACTION_TTL_MS = 10_000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [announce, setAnnounce] = useState('');
  const nextID = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((cur) => cur.filter((t) => t.id !== id));
  }, []);

  // autoDismiss —— closes a transient toast, unless focus is inside the toaster or the pointer is over
  // it; then it waits until both have left (an undo the owner is reaching for must not vanish under
  // the mouse). The whole region counts, not just this toast: the stack is anchored at the bottom, so
  // an older toast leaving below would drop the one under the pointer by a toast's height.
  // Touch has no hover, so the finger reaching for a newer RESTORE is not "in use" yet: an older
  // toast also waits while any newer toast with an action is still shown.
  const autoDismiss = useCallback((id: number, ms: number) => {
    const tick = () => {
      if (inUse(document.querySelector('[data-testid="toaster"]')) || newerActionShown(id)) { setTimeout(tick, ms); return; }
      dismiss(id);
    };
    setTimeout(tick, ms);
  }, [dismiss]);

  const t = useTranslations('adminShell.toast');
  const actionsNote = t('actionsAvailable');
  // Newest first: the stack is anchored at the bottom edge, so a new toast lands on top and the
  // existing ones do not move (a RESTORE stays where the owner saw it). DOM order = visual order.
  const show = useCallback((item: ToastItem) => {
    setItems((cur) => [item, ...cur]);
    setAnnounce((prev) => announcement(item.text, item.action, prev, actionsNote));
    if (item.kind !== 'error') autoDismiss(item.id, item.action ? ACTION_TTL_MS : TTL_MS);
  }, [autoDismiss, actionsNote]);

  const [hold, held] = useHeldWhileModal(show);

  const push = useCallback((kind: ToastKind, text: string, action?: ToastAction) => {
    hold({ id: nextID.current++, kind, text, action });
  }, [hold]);

  const api = useMemo<ToastAPI>(() => ({
    success: (t, a) => push('success', t, a),
    error:   (t) => push('error', t),
    info:    (t, a) => push('info', t, a),
  }), [push]);

  const state = useMemo<ToastState>(
    () => ({ items, held, announce, dismiss }), [items, held, announce, dismiss],
  );

  return (
    <ToastCtx.Provider value={api}>
      <ToastListCtx.Provider value={state}>
        {children}
      </ToastListCtx.Provider>
    </ToastCtx.Provider>
  );
}

// U+00A0 (no-break space). VoiceOver skips a repeat of the last message, so a repeat gets this
// appended. It alternates against the last announced text: the third identical message differs from
// the second just as the second differed from the first.
const NBSP = String.fromCharCode(0xa0);

function announcement(text: string, action: ToastAction | undefined, prev: string, actionsNote: string): string {
  const base = action ? `${text}. ${actionsNote}` : text;
  return prev === base ? `${base}${NBSP}` : base;
}

// inUse —— the owner is on the toaster: focus is inside it, or the pointer is over it.
function inUse(region: Element | null): boolean {
  return region !== null && (region.contains(document.activeElement) || region.matches(':hover'));
}

// newerActionShown —— a toast newer than `id` (ids only grow) that carries an action is on screen.
function newerActionShown(id: number): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-toast-id]')).some(
    (c) => Number(c.dataset.toastId) > id && c.querySelector('[data-testid="toast-action"]') !== null,
  );
}

function modalOpen(): boolean {
  return document.querySelector('dialog:modal') !== null;
}

// MODAL_CLOSED —— ModalShell dispatches this on the document right after its close(). It is needed
// because ModalShell closes the dialog while React unmounts it: the native `close` event fires a
// task later, on a node already out of the document, so the document never hears it.
export const MODAL_CLOSED = 'standmeet:modal-closed';

// useHeldWhileModal —— returns a push that shows a toast now, or holds it while a modal <dialog> is
// open. `close` does not bubble, so a capture listener on the document hears a dialog that closes
// while still in the page; MODAL_CLOSED covers ModalShell. When no modal is left, the held toasts
// show in order.
function useHeldWhileModal(
  show: (item: ToastItem) => void,
): [push: (item: ToastItem) => void, held: readonly ToastItem[]] {
  const queue = useRef<ToastItem[]>([]);
  // held —— a copy of the queue for rendering: ModalShell shows held errors inline, so an error
  // fired inside a modal is read there, not only after the modal closes.
  const [held, setHeld] = useState<readonly ToastItem[]>([]);
  useEffect(() => {
    const flush = () => {
      if (modalOpen()) return;
      queue.current.splice(0).forEach(show);
      setHeld([]);
    };
    document.addEventListener('close', flush, true);
    document.addEventListener(MODAL_CLOSED, flush);
    return () => {
      document.removeEventListener('close', flush, true);
      document.removeEventListener(MODAL_CLOSED, flush);
    };
  }, [show]);
  const push = useCallback((item: ToastItem) => {
    if (modalOpen()) { queue.current.push(item); setHeld([...queue.current]); return; }
    show(item);
  }, [show]);
  return [push, held];
}

// useHeldErrors —— the error toasts waiting for the open modal to close (ModalShell shows them).
export function useHeldErrors(): readonly { id: number; text: string }[] {
  return useContext(ToastListCtx).held.filter((t) => t.kind === 'error');
}

export function useToast(): ToastAPI {
  const ctx = useContext(ToastCtx);
  return ctx ?? noopToast;
}

const noopToast: ToastAPI = {
  success: () => undefined,
  error: () => undefined,
  info: () => undefined,
};

// Toaster —— renders the panel. Needs the layout to mount it itself (not a portal, because our
// fixed positioning + z-index already aligns cleanly with the design chrome). It is not a popover:
// a toast never shows over a modal (it waits, above), so it never needs the top layer.
export function Toaster() {
  const { items, announce, dismiss } = useContext(ToastListCtx);
  const t = useTranslations('adminShell.toast');
  const region = useRef<HTMLDivElement | null>(null);
  // prior —— where focus was before it entered the toaster; it goes back there when the last
  // focused toast is dismissed.
  const prior = useRef<HTMLElement | null>(null);
  const close = (id: number) => { focusAfterDismiss(region.current, id, prior.current); dismiss(id); };
  // A toast that mounts over the focused control (a remove's next row) scrolls it clear.
  useEffect(() => { requestAnimationFrame(revealFocused); }, [items]);
  return (
    <div
      ref={region}
      role="region"
      aria-label={t('region')}
      onFocus={(e) => rememberPrior(e.currentTarget, e.relatedTarget, prior)}
      className="sm-toaster sm-z-toast flex flex-col gap-2 max-w-[24em]"
      data-testid="toaster"
    >
      <div aria-live="polite" className="sr-only">{announce}</div>
      {items.map((t) => <ToastCard key={t.id} item={t} onClose={() => close(t.id)} />)}
    </div>
  );
}

// rememberPrior —— focus entering the toaster from outside records where it came from.
function rememberPrior(region: HTMLElement, from: EventTarget | null, prior: { current: HTMLElement | null }) {
  if (from instanceof HTMLElement && !region.contains(from)) prior.current = from;
}

// focusAfterDismiss —— a dismissed toast that holds focus would drop it to <body>. Focus moves to the
// next toast's close button (the one below, else the one above), else back to where it was before.
function focusAfterDismiss(region: HTMLElement | null, id: number, prior: HTMLElement | null) {
  const cards = Array.from(region?.querySelectorAll<HTMLElement>('[data-toast-id]') ?? []);
  const i = cards.findIndex((c) => c.dataset.toastId === String(id));
  if (i < 0 || !cards[i]!.contains(document.activeElement)) return;
  const next = cards[i + 1] ?? cards[i - 1];
  const target = next?.querySelector<HTMLElement>('[data-testid="toast-close"]') ?? prior;
  target?.focus();
}

const TONE: Record<ToastKind, string> = {
  error: 'border-(--color-accent)',
  success: 'border-(--color-ink)',
  info: 'border-(--color-rule)',
};

const KIND_KEY: Record<ToastKind, 'kindError' | 'kindSuccess' | 'kindInfo'> = {
  error: 'kindError',
  success: 'kindSuccess',
  info: 'kindInfo',
};

function ToastCard({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const t = useTranslations('adminShell.toast');
  return (
    <div
      data-testid={`toast-${item.kind}`}
      data-toast-id={item.id}
      className={`flex items-center gap-3 border ${TONE[item.kind]} bg-(--color-paper) pl-4 pr-1 py-1 rounded-sm shadow-sm reading-tight text-small text-(--color-ink)`}
    >
      <span className="flex-1 py-2">
        <span className="mono text-meta tracking-[0.16em] uppercase mr-2 align-middle">
          {t(KIND_KEY[item.kind])}
        </span>
        <span className="align-middle">{item.text}</span>
      </span>
      {item.action ? <ActionButton action={item.action} onClose={onClose} /> : null}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        data-testid="toast-close"
        className="sm-hit inline-flex items-center justify-center px-2 mono text-body text-(--color-muted) hover:text-(--color-ink)"
      >
        {'×'}
      </button>
    </div>
  );
}

function ActionButton({ action, onClose }: { action: ToastAction; onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={() => { action.onClick(); onClose(); }}
      data-testid="toast-action"
      className="sm-hit inline-flex items-center px-2 mono text-meta tracking-[0.12em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
    >
      {action.label}
    </button>
  );
}

// useEffectErrorToast —— "overflows" an (err: string | null) state error into a toast.
// Used on hooks like use-domain / use-handle that keep their error in their own state:
// call useEffectErrorToast(hook.error), and a hook error automatically pops a toast.
export function useEffectErrorToast(error: string | null): void {
  const toast = useToast();
  useEffect(() => {
    error && toast.error(error);
  }, [error, toast]);
}
