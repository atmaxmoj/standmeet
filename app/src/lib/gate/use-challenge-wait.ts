// use-challenge-wait —— a throttled gate door (too many codes / too many requests) needs the
// human check's ticket before its next send. The send button stays enabled while it waits: a press
// without the ticket sends nothing, says so in the door's status line, and moves focus to the check.
// Without a captcha site key there is no check to wait for, and the press goes to the backend,
// which says why it refuses.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useCaptchaSiteKey } from '@/lib/auth/use-captcha-site-key';

export function useChallengeWait(locked: boolean, token: string) {
  const { siteKey } = useCaptchaSiteKey();
  // ref —— the check's wrapper (tabIndex -1), the focus target of a press that must wait.
  const ref = useRef<HTMLDivElement | null>(null);
  const [pressed, setPressed] = useState(false);
  // held —— counts presses that had to wait. Focus moves after the render that wrote the "finish
  // the check" line, so the box's aria-describedby reads it (the line is not live: read once).
  const [held, setHeld] = useState(0);
  useEffect(() => { held > 0 && ref.current?.focus(); }, [held]);
  const waiting = siteKey !== '' && locked && token === '';
  // stop —— true when this press must wait: it marks the press and moves focus to the check.
  const stop = useCallback((): boolean => {
    setPressed(waiting);
    waiting && setHeld((n) => n + 1);
    return waiting;
  }, [waiting]);
  // pointed —— the "finish the check first" line shows until the ticket arrives.
  return { ref, pointed: pressed && waiting, stop };
}

export type ChallengeWait = ReturnType<typeof useChallengeWait>;
