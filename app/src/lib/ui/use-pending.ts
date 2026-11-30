// use-pending —— the pending state of ONE button. While its action is in flight the button carries
// aria-busy="true" and the `sm-pending` class draws it quieter with a trailing "…" (sm-atoms.css). A
// repeat press while busy is ignored, not greyed out: the button stays a button.
//
//   const pending = usePending();
//   <button type="button" {...pending.props(() => run(() => hook.save(x)))} className="sm-pending …">
//
// The action's promise decides how long it is busy. A caller that tracks its own busy flag passes it
// in (usePending(busy)), for an onClick that does not return the promise.
// A hook, not a <PendingButton>: data-testid belongs on the plain <button>, never on a component.

'use client';

import { useState } from 'react';

type Press = { preventDefault: () => void };

export function usePending(external = false) {
  const [running, setRunning] = useState(false);
  const busy = external || running;
  const props = (action: () => unknown) => ({
    'aria-busy': busy ? (true as const) : undefined,
    onClick: (e: Press) => press(e, busy, () => track(action(), setRunning)),
  });
  return { busy, props };
}

// usePendingSubmit —— the same for a form: pass the submit work, put `onSubmit` on the <form> and
// aria-busy={busy || undefined} + `sm-pending` on its submit button. The submit never reloads the
// page, and a repeat press while the work runs is ignored. An action that returns no promise (a
// validation stop) never marks the button busy.
//
//   const { busy, onSubmit } = usePendingSubmit(() => save(form));
export function usePendingSubmit(action: () => unknown) {
  const [running, setRunning] = useState(false);
  const onSubmit = (e: Press): void => {
    e.preventDefault();
    press(e, running, () => track(action(), setRunning));
  };
  return { busy: running, onSubmit };
}

function press(e: Press, busy: boolean, start: () => void) {
  if (busy) { e.preventDefault(); return; }
  start();
}

function track(out: unknown, setRunning: (v: boolean) => void) {
  if (!(out instanceof Promise)) return;
  setRunning(true);
  // then(stop, stop), not finally(): finally re-throws a rejection nobody would catch here. The
  // action reports its own failure (useAction).
  const stop = () => setRunning(false);
  void out.then(stop, stop);
}
