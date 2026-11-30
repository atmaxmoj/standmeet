// ConfirmDelete —— the one control for a permanent delete / revoke / remove in a row. The first
// click asks in place ("can't be undone" + the action again + keep); only the second acts. A
// trashable item does not use this: it deletes at once and offers a restore toast.
//
// The trigger keeps the caller's data-testid; the second step's button is `${testId}-confirm`.
// The trigger's accessible name carries the item ("delete Ada's role"), so a list of rows does not
// read as "delete, delete, delete". Focus moves to "keep" when the question opens and back to the
// trigger when it closes, so a keyboard user never lands on <body>.

'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';

type Props = {
  // label —— the visible verb, from the caller's own messages ("delete", "revoke", "remove").
  label: string;
  // name —— what the row is, for the accessible name.
  name: string;
  testId: string;
  // onConfirm —— may return the delete's promise: the trigger then shows aria-busy + sm-pending
  // until it settles, and a press on it meanwhile is ignored.
  onConfirm: () => unknown;
  className?: string;
};

const TRIGGER = 'sm-btn sm-btn-danger sm-btn-sm sm-hit sm-pending';
const CONFIRM = 'sm-btn sm-btn-accent sm-btn-sm sm-hit';
const KEEP = 'sm-btn sm-btn-ghost sm-btn-sm sm-hit';

export function ConfirmDelete({ label, name, testId, onConfirm, className = '' }: Props) {
  const t = useTranslations('adminShell.confirmDelete');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useReturnFocus(asking);
  // The row leaving on success moves focus to the next row's delete (focus-after-remove).
  const { ref: question, arm } = useFocusAfterRemove<HTMLSpanElement>();
  const confirm = () => {
    arm();
    setAsking(false);
    setBusy(true);
    const stop = () => setBusy(false);
    void Promise.resolve(onConfirm()).then(stop, stop);
  };
  return asking ? (
    <span ref={question} data-remove="" role="group" aria-label={t('aria', { action: label, name })} className={`inline-flex flex-wrap items-center gap-3 ${className}`}>
      <span className="font-serif text-small text-(--color-ink)">{t('ask')}</span>
      <button type="button" data-testid={`${testId}-confirm`} onClick={confirm} className={CONFIRM}>
        {label}
      </button>
      <button type="button" ref={focusOnMount} onClick={() => setAsking(false)} className={KEEP}>
        {t('keep')}
      </button>
    </span>
  ) : (
    <button
      type="button" ref={trigger} data-testid={testId} data-remove=""
      aria-label={t('aria', { action: label, name })} aria-busy={busy}
      onClick={() => busy || setAsking(true)}
      className={`${TRIGGER} ${className}`}
    >
      {label}
    </button>
  );
}

// useReturnFocus —— after a swapped-in control (a question, an inline editor) closes, focus goes
// back to the trigger that opened it. Only after it was open: the first render must not steal
// focus. Shared by every in-place swap in admin (editors, confirms), so focus never lands on <body>.
// It acts only when focus did drop to <body>: a swap that closed because focus moved on (a blur,
// a Tab) keeps the owner where they went.
export function useReturnFocus<T extends HTMLElement = HTMLButtonElement>(open: boolean) {
  const ref = useRef<T>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    focusIf(!open && wasOpen.current && focusDropped(), ref.current);
    wasOpen.current = open;
  }, [open]);
  return ref;
}

function focusDropped(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

function focusIf(on: boolean, el: HTMLElement | null): void {
  on && el?.focus();
}

// focusOnMount —— a stable ref callback (module-level, so React calls it once per mount, not on
// every render): the swapped-in control takes focus when it opens.
export function focusOnMount(el: HTMLElement | null): void {
  el?.focus();
}
