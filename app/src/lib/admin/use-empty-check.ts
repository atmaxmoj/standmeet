// use-empty-check —— the "write something first" check for a text box whose button stays enabled
// (MWG forms: do not disable a submit to block validation). A press on an empty box shows the
// reason beside it and moves focus into the box; typing hides the reason again.
//
// Focus moves in an effect, after the reason is rendered and named by aria-describedby, so the
// screen reader reads the reason when the box takes focus (MWG accessible-error-announcement).

'use client';

import { useEffect, useId, useRef, useState } from 'react';

export function useEmptyCheck(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  // failed —— how many presses in a row found the box empty; 0 after a press that went through.
  const [failed, setFailed] = useState(0);
  useEffect(() => { focusAfterFail(ref.current, failed); }, [failed]);
  const empty = value.trim() === '';
  const show = failed > 0 && empty;
  // check —— true when there is text to send; otherwise records the failed press.
  const check = (): boolean => {
    setFailed(empty ? failed + 1 : 0);
    return !empty;
  };
  // guard —— the button's handler: runs `send` only when the box has text.
  const guard = (send: () => void) => () => { if (check()) send(); };
  return { ref, id, show, describedBy: show ? id : undefined, check, guard };
}

function focusAfterFail(el: HTMLTextAreaElement | null, failed: number): void {
  if (failed > 0) el?.focus();
}
