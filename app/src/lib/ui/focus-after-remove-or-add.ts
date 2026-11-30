// useFocusAfterRemoveOrAdd —— for a list the owner edits in place (a form's repeatable rows, no
// server round trip): when a row's remove takes it away, focus goes to the next row's remove, else
// the previous row's (useFocusAfterRemove), and with no row left, to the list's add button.
//
// Markup: each row carries `data-row="<list name>"`, its remove control `data-remove`, and the add
// button `data-add="<list name>"`. Put `ref` on the remove control and call `arm()` just before the
// remove; the hook's component must unmount with the row (key rows by a stable id, not the index).

import { useEffect, useRef } from 'react';

import { planFocusAfterRemove } from '@/lib/ui/focus-after-remove';

export function useFocusAfterRemoveOrAdd<T extends HTMLElement = HTMLButtonElement>() {
  const ref = useRef<T>(null);
  const plan = useRef<() => void>(noop);
  useEffect(() => {
    const armed = plan;
    return () => armed.current();
  }, []);
  const arm = () => {
    plan.current = planRemoveOrAdd(ref.current);
  };
  return { ref, arm };
}

function planRemoveOrAdd(from: HTMLElement | null): () => void {
  const name = CSS.escape(listName(from));
  const add = document.querySelector<HTMLElement>(`[data-add="${name}"]`);
  const peers = document.querySelectorAll(`[data-row="${name}"]`).length;
  return peers > 1 ? planFocusAfterRemove(from) : () => focusIfDropped(add);
}

function listName(from: HTMLElement | null): string {
  return from?.closest<HTMLElement>('[data-row]')?.dataset.row ?? '';
}

function focusIfDropped(el: HTMLElement | null): void {
  const dropped = document.activeElement === null || document.activeElement === document.body;
  dropped && el?.focus();
}

function noop(): void {}
