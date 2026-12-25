// session-recovery —— the single convergence point for a dead backend
// session (401).
//
// Principle: the backend session is the only source of truth. Once a token
// is rejected by the backend (expired / instance reset / revoked), the
// client can no longer blithely keep pretending it's still signed in using
// the old identity (name / quota) in localStorage — it must be cleared,
// and control returns to the entry flow.
//
// Where to go back to: whether an access code is still on hand (an access
// code is the credential for entering chat).
//   - Has a code → re-enter the "has a code" flow: put the code back into
//     pending, pop the name picker, ask for a name like a first-time
//     entry and issue a brand-new session (which also re-validates the
//     code is still good).
//   - No code → fall back to /gate.

'use client';

import { chatBaseURL } from './api.js';
import { clearStoredSession } from './stored-session.js';
import { usePendingCodeStore } from './use-pending-code-store.js';
import { peekStoredSession, useVisitorSessionStore } from './session-store.js';

// clearVisitorSession —— clears both localStorage entries together: the
// display identity (standmeet-session) + the chat auth credential
// (standmeet:visitor-session). Avoids holding onto a dead token / stale
// name. The credential goes first: clearing the store tells its listeners
// the session ended, and the agent reads the credential again right then.
export function clearVisitorSession(): void {
  clearStoredSession();
  useVisitorSessionStore.getState().clear();
}

// clearAndPreserveCode —— clears the dead session, but first rescues the
// access code into pending (if there is one), and returns whether a code
// was rescued. Both entry points into dead-session handling must go
// through this:
//   1. the mount probe validate-session (401 → clear)
//   2. chat restore's recoverFromDeadSession
// Otherwise there's a race: if the probe's "bare clear" (not re-seeding the
// code) wins the race, the code is lost — the later restore can't find it
// in localStorage or pending, wrongly concludes "no code" and jumps to
// /gate instead of re-popping the name picker. The code is read from
// pending first, falling back to localStorage (when both instances on the
// same page run cleanup, the first one has already stuffed the code into
// pending).
//
// A code already pending wins over the dead session's: it is the one the visitor just brought.
// Rescuing the old code over it replaced a fresh code with a revoked one (sijie.xyz, 2026-10-16).
//
// The code goes into pending BEFORE the session is cleared: the other order leaves one render
// with neither a session nor a code, and a page that reads that as "this visitor's session just
// ended, nothing to show" sends them home instead of asking for their name (use-leave-for-home;
// sijie.xyz, 2026-10-07).
export function clearAndPreserveCode(): boolean {
  const code = usePendingCodeStore.getState().code ?? peekStoredSession()?.code ?? '';
  if (code !== '') usePendingCodeStore.getState().setCode(code);
  clearVisitorSession();
  return code !== '';
}

// recoverFromDeadSession —— clears the dead session and returns to the
// entry flow depending on whether there's a code: has a code → re-seed
// pending (name picker pops again); no code → fall back to /gate.
export function recoverFromDeadSession(): void {
  if (clearAndPreserveCode()) return;
  if (typeof window !== 'undefined') {
    // The instance's gate — on the embed that is another origin (chatBaseURL).
    window.location.href = `${chatBaseURL()}/gate`;
  }
}
