// use-action —— the default wrap-up for running an "owner-triggered mutation": success →
// success toast (optional), failure → reportError (401 redirects to login / everything else is
// an error toast). Replaces the `const ok = await x(); ok && toast.success(...)` idiom that was
// everywhere — that idiom only gave feedback on success and stayed silent on failure. Mutations
// now **throw** (no longer swallowed into false), and this is the one place that catches them.
//
//   const run = useAction();
//   run(() => hook.createCode(input), { success: 'Code created' });
//
// For non-default handling (rolling back optimistic state, inline-in-place, conflict
// highlighting, redirecting elsewhere) — don't use run, do your own try/catch at the call site.

'use client';

import { useCallback, useRef, useState } from 'react';

import { useToast } from '@/lib/ui/toast';
import { useReportError } from '@/lib/ui/use-report-error';

interface ActionOpts {
  success?: string;
  // key —— opt-in repeat guard. While a run with this key is in flight, another run with the same
  // key is ignored (a double click on one button). Without a key every call runs: the function's
  // source text is NOT a key — every row's `() => hook.remove(id)` has the same text, so keying on
  // it dropped a press on row B while row A ran. Pass one per row (`revoke:${code}`).
  key?: string;
}

type Run = (fn: () => Promise<unknown>, opts?: ActionOpts) => Promise<void>;

export function useAction(): Run {
  return useActionState()[0];
}

export function useActionState(): [run: Run, busy: boolean] {
  const toast = useToast();
  const report = useReportError();
  const inFlight = useRef(new Set<string>());
  const running = useRef(0);
  const [count, setCount] = useState(0);
  const run = useCallback<Run>(async (fn, opts) => {
    const key = opts?.key;
    if (key !== undefined && inFlight.current.has(key)) return;
    key !== undefined && inFlight.current.add(key);
    running.current += 1;
    setCount(running.current);
    try {
      await fn();
      opts?.success !== undefined && toast.success(opts.success);
    } catch (e) {
      report(e);
    } finally {
      key !== undefined && inFlight.current.delete(key);
      running.current -= 1;
      setCount(running.current);
    }
  }, [toast, report]);
  return [run, count > 0];
}
