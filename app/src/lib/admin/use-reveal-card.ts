// use-reveal-card —— a tile picked in the suppliers "+ add a service" modal lands on that
// service's card: the card scrolls into view, its connect form opens, and focus goes to its first
// field. The card's form loads after the card mounts, so this waits for `ready`.

import { useEffect, type RefObject } from 'react';

const FIRST_FIELD = 'input:not([type=hidden]):not([readonly]), select, textarea';

export function useRevealCard(ref: RefObject<HTMLDetailsElement | null>, reveal: boolean, ready: boolean): void {
  useEffect(() => {
    const form = ref.current;
    if (!reveal || !ready || form === null) return;
    form.open = true;
    form.parentElement?.scrollIntoView({ block: 'start' });
    // No field (a sign-in-only service): focus lands on the form's own toggle instead.
    const first = form.querySelector<HTMLElement>(FIRST_FIELD) ?? form.querySelector<HTMLElement>('summary');
    first?.focus({ preventScroll: true });
  }, [ref, reveal, ready]);
}
