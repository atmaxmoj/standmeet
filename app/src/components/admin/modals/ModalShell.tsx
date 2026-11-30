// ModalShell — the one modal every admin dialog goes through: a native <dialog> opened with
// showModal(). The browser supplies what the old hand-built overlay had to fake: the top layer (so
// no ancestor transform or z-index decides what it covers), an inert page behind it, focus moved
// inside, Esc and the back gesture, and focus returned to the trigger on close.
//
// **Still portaled into body.** The top layer fixes stacking, but CSS inheritance still follows
// the DOM: a dialog left inside a `visibility: hidden` drawer or an `inert` subtree would inherit
// that. Under <body> its only ancestor is the document.
//
// Closing: Esc / back fire the dialog's `close` event, which calls onClose. A click on the scrim
// does nothing — a form with typed input must not vanish on a stray tap (MWG dialog.md). The close
// button and each caller's cancel button call onClose; the parent unmounts the modal, and the
// layout-effect cleanup calls close() while the dialog is still in the document, so the browser
// returns focus to the trigger.
//
// Focus (MWG dialog.md): showModal() alone lands on the first focusable element, which is the
// header's close. After it, focus moves into the body: a field a caller focused (React autoFocus),
// else the body's first field, else its first control.
//
// Typed input (MWG dialog.md, dirty forms): after any input, close is held and a warning line shows,
// with a separate "discard what you typed" button in the warning row (left, under the title). Close
// pressed again keeps the warning: a second tap at the same spot never discards (MWG dialog.md:
// don't put a discard control under the pointer). Only the discard button, or a second Esc, closes.
// Typing again re-arms the guard. The row's space is reserved (the button is `invisible` at rest),
// so nothing jumps when the warning appears. While armed, close and discard are described by the
// warning line (aria-describedby). A held close or cancel moves focus to discard, so the warning is
// read and seen where focus is.
//
// Callers' cancel buttons go through the same guard: `useModalClose()` inside the modal, or the
// render-prop form of `footer`.
//
// Foot (`footer`): cancel and the primary action, pinned under the scroller (sm-modal-foot), so on a
// phone they stay on screen while a long body scrolls. The pattern every caller uses:
//
//   <ModalShell onClose={onClose} title={…} footer={(close) => (<>
//     <button type="button" onClick={close} className="sm-btn sm-btn-ghost">{t('cancel')}</button>
//     <button type="submit" form={formId} aria-busy={busy || undefined}
//       className="sm-pending sm-btn sm-btn-solid">{t('save')}</button>
//   </>)}>
//     <form id={formId} onSubmit={onSubmit} className="px-6 py-6">…fields…</form>
//   </ModalShell>
//
// The form lives in the body; its submit button lives in the foot and points back with `form=`.
// `{ busy, onSubmit } = usePendingSubmit(save)` (lib/ui/use-pending): the primary shows aria-busy +
// sm-pending while its request runs, and a repeat press is ignored, so two presses never create two.
//
// Widths are one set of three (sm-modal-s / -m / -l in grid-shell.css). A caller's maxWidth picks
// the smallest that holds it, so callers keep their prop and the page has three widths, not eight.

'use client';

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { ReactNode, RefObject } from 'react';

import { Announcer } from '@/lib/ui/announce';
import { MODAL_CLOSED, useHeldErrors } from '@/lib/ui/toast';

type Props = {
  onClose: () => void;
  kicker?: string;
  title: string;
  maxWidth?: number;
  // actions —— controls pinned in the header beside close, so they stay in reach while the body scrolls.
  actions?: ReactNode;
  // testId —— lands on the <dialog> element itself.
  testId?: string;
  // closeTestId —— lands on the header's close button.
  closeTestId?: string;
  // footer —— the button row (cancel + primary). Pinned at the frame's bottom edge, outside the
  // scroller. A form's submit button in it takes `form={id}`. Pass a function to get the guarded
  // close for the cancel button: `footer={(close) => …}`.
  footer?: ReactNode | ((close: () => void) => ReactNode);
  children: ReactNode;
};

// ModalCloseCtx —— the guarded close (requestClose) and reset. A cancel button inside the modal calls
// close, so typed input gets the same warning as the header's close. A child that discards its own
// typed input (a step's BACK) calls reset, so the shell forgets that input and close is not held.
type CloseCtx = { close: () => void; reset: () => void };
const NOOP = () => undefined;
const ModalCloseCtx = createContext<CloseCtx>({ close: NOOP, reset: NOOP });

// useModalClose —— call from any component rendered inside a ModalShell (body or foot).
export function useModalClose(): () => void {
  return useContext(ModalCloseCtx).close;
}

export function ModalShell(props: Props) {
  // mounted — there's no document during SSR; only portal after mount. A modal only ever appears
  // after user interaction, so this doesn't affect the first paint.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<ModalBody {...props} />, document.body) : null;
}

const WIDTHS: readonly (readonly [number, string])[] = [
  [460, 'sm-modal-s'], [640, 'sm-modal-m'], [Infinity, 'sm-modal-l'],
];

function widthClass(maxWidth: number): string {
  return WIDTHS.find(([max]) => maxWidth <= max)![1];
}

function ModalBody({ onClose, kicker, title, maxWidth = 540, actions, testId, closeTestId, footer, children }: Props) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const ref = useNativeModal(onClose, bodyRef);
  const guard = useDirtyGuard(ref, onClose);
  const titleId = useId();
  return (
    <dialog ref={ref} aria-labelledby={titleId} data-testid={testId} className={`sm-modal ${widthClass(maxWidth)}`}>
      <ModalCloseCtx.Provider value={guard.ctx}>
        <div className="sm-modal-frame rise crosshair">
          <span className="ch-tl" /><span className="ch-br" />
          <ModalHeader
            kicker={kicker} title={title} titleId={titleId} guard={guard} onDiscard={onClose}
            actions={actions} closeTestId={closeTestId}
          />
          {/* Frame is fixed, only this area scrolls — header/close always stay pinned. */}
          <div ref={bodyRef} className="flex-1 overflow-y-auto overscroll-contain min-h-0">
            {children}
          </div>
          <ModalFoot footer={footer} close={guard.close} />
        </div>
        {/* The page behind a modal is inert, so the dialog announces its own field errors. */}
        <Announcer inDialog />
      </ModalCloseCtx.Provider>
    </dialog>
  );
}

function ModalFoot({ footer, close }: { footer?: Props['footer']; close: () => void }) {
  const content = typeof footer === 'function' ? footer(close) : footer;
  return content ? <div className="sm-modal-foot">{content}</div> : null;
}

// useNativeModal —— showModal() on mount; the dialog's own `close` event (Esc, back gesture) calls
// the latest onClose. The listener comes off before the cleanup's close(), so unmounting never
// reports a second close to the caller.
function useNativeModal(
  onClose: () => void, bodyRef: RefObject<HTMLDivElement | null>,
): RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement | null>(null);
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const onDialogClose = () => latest.current();
    // A caller's autoFocus ran before showModal(); remember it, because showModal() moves focus.
    const prior = document.activeElement;
    dialog.showModal();
    focusBody(bodyRef.current!, prior);
    dialog.addEventListener('close', onDialogClose);
    return () => {
      dialog.removeEventListener('close', onDialogClose);
      dialog.close();
      // Toasts fired while this modal was open show now (lib/ui/toast).
      document.dispatchEvent(new Event(MODAL_CLOSED));
    };
  }, [bodyRef]);
  return ref;
}

const FIELD = 'input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])';
const CONTROL = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

// preventScroll: in a long body (a transcript) the first control can sit far down; the body stays
// at its top, where the owner starts reading.
function focusBody(body: HTMLElement, prior: Element | null) {
  const target = [prior, body.querySelector(FIELD), body.querySelector(CONTROL)]
    .find((el): el is HTMLElement => el instanceof HTMLElement && body.contains(el));
  target?.focus({ preventScroll: true });
}

type GuardState = { dirty: boolean; armed: boolean };
// Warned —— which way the owner tried to leave, so the line names the key or the button they used.
type Warned = 'esc' | 'close' | null;

// ON_CANCEL —— keyed by "dirty and not yet warned": stop this Esc and warn, or let it close.
const ON_CANCEL: Record<string, (e: Event, s: GuardState, warn: () => void) => void> = {
  true: (e, s, warn) => { e.preventDefault(); s.armed = true; warn(); },
  false: () => undefined,
};

// ON_CLOSE —— keyed by "dirty": the close button (and a caller's cancel) holds and warns every time
// while there is typed input; only the separate discard button closes then.
const ON_CLOSE: Record<string, (s: GuardState, close: () => void, warn: () => void) => void> = {
  true: (s, _close, warn) => { s.armed = true; warn(); },
  false: (_s, close) => close(),
};

function holds(s: GuardState): string {
  return String(s.dirty && !s.armed);
}

// held —— counts held closes. The focus effect keys on it, so a second held close (after the owner
// tabbed away from discard) moves focus to discard again, and the warning is read again.
type Guard = { warned: Warned; held: number; close: () => void; ctx: CloseCtx };

// useDirtyGuard —— any `input` inside the dialog makes it dirty and re-arms the guard (a fresh edit
// after a warning deserves a fresh warning). The first Esc (`cancel`) while dirty is held and the
// warning shows; the next Esc closes. Close never discards while dirty. reset() forgets the input.
function useDirtyGuard(ref: RefObject<HTMLDialogElement | null>, onClose: () => void): Guard {
  const [warned, setWarned] = useState<Warned>(null);
  const [held, setHeld] = useState(0);
  const state = useRef<GuardState>({ dirty: false, armed: false });
  useEffect(() => {
    const dialog = ref.current!;
    const s = state.current;
    const onInput = () => { s.dirty = true; s.armed = false; setWarned(null); };
    const onCancel = (e: Event) => ON_CANCEL[holds(s)]!(e, s, () => setWarned('esc'));
    dialog.addEventListener('input', onInput);
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('input', onInput);
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [ref]);
  const warnClose = () => { setWarned('close'); setHeld((n) => n + 1); };
  const close = () => ON_CLOSE[String(state.current.dirty)]!(state.current, onClose, warnClose);
  const reset = () => { state.current.dirty = false; state.current.armed = false; setWarned(null); };
  return { warned, held, close, ctx: { close, reset } };
}

// ModalHeader —— the title block, then the caller's actions; the row wraps on a narrow screen. Close
// is pinned to the top-right corner (24px in), so it never wraps away from where the owner looks;
// the discard button sits in the title block on the left, never under close.
function ModalHeader({
  kicker, title, titleId, guard, onDiscard, actions, closeTestId,
}: {
  kicker?: string; title: string; titleId: string; guard: Guard; onDiscard: () => void; actions?: ReactNode;
  closeTestId?: string;
}) {
  const t = useTranslations('adminShell.modal');
  const warnId = useId();
  return (
    <div className="shrink-0 relative flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3 pl-6 pr-24 py-5 border-b border-(--color-rule)">
      <div className="min-w-0">
        {kicker ? <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-1">{kicker}</div> : null}
        <h1 id={titleId} className="m-0 font-serif font-normal text-(--color-ink) text-title">{title}</h1>
        <WarningRow warned={guard.warned} held={guard.held} warnId={warnId} onDiscard={onDiscard} />
      </div>
      <HeaderActions actions={actions} />
      <button
        type="button"
        onClick={guard.close}
        data-testid={closeTestId}
        aria-describedby={guard.warned ? warnId : undefined}
        className="absolute top-6 right-6 sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('close')}
      </button>
    </div>
  );
}

// WarningRow —— the warning line plus its discard button. Each warning is read once: a held close
// moves focus to discard, whose aria-describedby reads the line, so that text sits in the non-live
// part; Esc moves no focus, so its text sits in the always-mounted live part. The button is always
// rendered (`invisible` at rest, so it is neither seen nor focusable), so the row's height never
// changes. Below the line, an error toast fired while this modal is open (it waits for the modal to
// close, and moves no focus) is shown in its own live region.
const CLOSE_KEY: Record<string, 'unsaved' | null> = { esc: null, close: 'unsaved', null: null };
const ESC_KEY: Record<string, 'escAgain' | null> = { esc: 'escAgain', close: null, null: null };
const DISCARD_CLS: Record<string, string> = { true: '', false: 'invisible' };

function WarningRow({ warned, held, warnId, onDiscard }: {
  warned: Warned; held: number; warnId: string; onDiscard: () => void;
}) {
  const t = useTranslations('adminShell.modal');
  const errors = useHeldErrors();
  const discardRef = useFocusOnCloseWarning(warned, held);
  return (
    <div className="flex flex-wrap items-center gap-x-4">
      <div className="mono text-meta text-(--color-accent)" data-testid="modal-notice">
        <p id={warnId} className="m-0 min-h-4">
          <NoticeText k={CLOSE_KEY[String(warned)] ?? null} />
          <span aria-live="polite"><NoticeText k={ESC_KEY[String(warned)] ?? null} /></span>
        </p>
        <div aria-live="polite">{errors.map((e) => <p key={e.id} className="m-0">{e.text}</p>)}</div>
      </div>
      <button
        ref={discardRef}
        type="button"
        onClick={onDiscard}
        data-testid="modal-discard"
        aria-describedby={warnId}
        className={`${DISCARD_CLS[String(warned !== null)]} sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-accent) underline underline-offset-4`}
      >
        {t('discard')}
      </button>
    </div>
  );
}

function NoticeText({ k }: { k: 'unsaved' | 'escAgain' | null }) {
  const t = useTranslations('adminShell.modal');
  return k ? <>{t(k)}</> : null;
}

// useFocusOnCloseWarning —— a close or a footer cancel that is held moves focus to the discard
// button. Its aria-describedby reads the warning, and the warning is in view next to focus: on a
// phone a footer cancel sits ~600px below the header's warning row. Esc keeps focus where it is
// (the line says "press Esc again"). The button is visible by this effect: it runs after the render
// that drops `invisible`. `held` changes on every held close, so each one moves focus again.
function useFocusOnCloseWarning(warned: Warned, held: number): RefObject<HTMLButtonElement | null> {
  const ref = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    warned === 'close' && ref.current?.focus();
  }, [warned, held]);
  return ref;
}

function HeaderActions({ actions }: { actions?: ReactNode }) {
  return actions ? <div className="flex items-center gap-4">{actions}</div> : null;
}
