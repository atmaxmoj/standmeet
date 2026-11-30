// use-gate —— the state machine for /gate.
//
// Three submit paths:
//   - code: POST /api/v1/sessions {mode:'code', code} → get session_token →
//     redirect / (the chat instance reuses the cookie/session on mount)
//   - byoai: POST /api/v1/sessions {mode:'byoai', byoai_provider} (the
//     server only needs the provider; endpoint+model travel in the chat
//     header) → once the session comes back, the BYOAI
//     {provider,endpoint,model,key} bundle goes into the browser vault
//     (lib/gate/byoai-vault.ts) → redirect /
//   - request: POST /api/v1/access-requests (no handle field — v1 is
//     single-owner)
//
// All client-side hooks; the business logic all lives here. Components
// only render.

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { storeBYOAI, type PublicSessionResponse } from '@standmeet/sdk-core';
import {
  issueBYOAISession, issueCodeSession, persistSession, useVisitorSessionStore,
} from '@standmeet/sdk';

import { rememberVisitorName } from '@/lib/visitor/visitor-name';

// storeDisplaySession —— folds the issue response into the SessionStrip
// display store. Shared by both the code and byoai paths: role-specific
// fields (code/visitor/byoai/provider) are passed by the caller, while
// quota/members/startedAt plus #122's email/ownerCanDeliver are mapped
// uniformly here.
function storeDisplaySession(
  sess: PublicSessionResponse,
  fields: { code: string | null; visitor: string | null; byoai: boolean; byoaiProvider: string },
): void {
  useVisitorSessionStore.getState().setSession({
    ...fields,
    // label —— this code's name; the strip and the welcome message use it
    // to say "which slice you're in". This used to be hardcoded to null,
    // so the `?? 'invited'` fallback in both places always kicked in and
    // every code got called "invited" (UX-68). The fallback itself is
    // correct (per the design: fall back only when there's no label) —
    // the bug was throwing away the real value on this line.
    label: sess.code_label ?? null,
    used: sess.quota.used_turns,
    max: sess.quota.max_turns,
    maxMembers: sess.quota.max_members,
    memberCount: sess.members.length,
    startedAt: Date.now(),
    email: '',
    ownerCanDeliver: sess.owner_can_deliver ?? false,
  });
}

// Provider —— the provider name submitted for BYOAI. Left as string rather
// than narrowed, because the new backend supports a long list — anthropic
// / openai / deepseek / kimi / groq / siliconflow / openrouter / together /
// custom — and enumerating them all isn't worth it; the server rejects
// invalid values anyway.
export type Provider = string;

// BYOAISubmitInput —— the 4 fields submitted together from the /gate BYOAI
// panel. endpoint + model are required (custom requires the owner to fill
// them in; for a preset, the UI prefills the default and that flows
// through here too, so by this point they're always non-empty). The key is
// encrypted by the vault and lands in localStorage; the session still only
// sends provider to the server.
export interface BYOAISubmitInput {
  provider: Provider;
  endpoint: string;
  model: string;
  key: string;
}

// SubmitState.locked —— whether the last failure was a per-IP lock (the
// backend envelope's code=`code_locked`). That's a different thing from
// "wrong code", and the next step differs too: one is retyping, the other
// is **passing a captcha**. The backend honors this way out
// (`code_guard.go`: a valid token unlocks immediately), so the UI has to
// offer it (F-G-3).
export type SubmitState = { busy: boolean; error: string | null; locked: boolean };

// GateHook —— there are three doors on the gate, and **each door's own
// success or failure belongs only to it**.
//
// The previous version had one shared state read by all three doors: when
// the message door got blocked per-IP, the "enter access code" field would
// also light up red and pop a captcha, even though that door was never
// locked — the UI was bearing witness to a state that didn't exist, and
// printing another door's reason underneath it (F-G-6). Splitting into
// three isn't for tidiness — it makes that bug **impossible to write**.
export interface GateHook {
  code: SubmitState;
  byoai: SubmitState;
  request: SubmitState;
  submitCode: (code: string, visitorName: string, captchaToken?: string) => Promise<boolean>;
  submitBYOAI: (input: BYOAISubmitInput) => Promise<boolean>;
  submitRequest: (input: AccessRequestInput) => Promise<boolean>;
}

const IDLE: SubmitState = { busy: false, error: null, locked: false };

export interface AccessRequestInput {
  email: string;
  name: string;
  org: string;
  message: string;
  // captcha_token —— the pass used to get through after being blocked for
  // sending too many (F-G-4). The field name matches the wire format
  // because it's JSON.stringify'd out directly.
  captcha_token?: string;
}

// owner —— the owner's first name, for the "{owner} turned this code off" refusal.
export function useGate(owner = ''): GateHook {
  const [code, setCodeState] = useState<SubmitState>(IDLE);
  const [byoai, setByoaiState] = useState<SubmitState>(IDLE);
  const [request, setRequestState] = useState<SubmitState>(IDLE);
  const sayError = useSubmitErrorText();
  const sayCode = useCodeRefusalText(owner, sayError);

  const submitCode = useCallback(async (
    code: string, visitorName: string, captchaToken = '',
  ): Promise<boolean> => {
    return await runSubmit(setCodeState, sayCode, async () => {
      const trimmedCode = code.trim();
      const trimmedName = visitorName.trim();
      const sess = await issueCodeSession({
        code: trimmedCode, visitor_name: trimmedName,
        // Don't send an empty string: the backend ignores this field when
        // captcha is off, but a field that's always present, even empty,
        // could look like "the token is already attached".
        ...(captchaToken === '' ? {} : { captcha_token: captchaToken }),
      });
      // F-A-5: keep the remembered name in sync with the /gate entry so a later
      // VisitorNamePicker (a genuinely new code) prefills THIS identity, not a
      // stale name from an earlier picker use.
      (trimmedName !== '') && rememberVisitorName(trimmedName);
      persistSession(sess, false);
      storeDisplaySession(sess, {
        code: sess.code ?? trimmedCode,
        visitor: sess.visitor_name ?? trimmedName ?? null,
        byoai: false, byoaiProvider: '',
      });
      return true;
    });
  }, [sayCode]);

  const submitBYOAI = useCallback(
    async (input: BYOAISubmitInput): Promise<boolean> => {
      return await runSubmit(setByoaiState, sayError, async () => {
        const sess = await issueBYOAISession({ byoai_provider: input.provider });
        await storeBYOAI({
          provider: input.provider,
          endpoint: input.endpoint.trim(),
          model: input.model.trim(),
          key: input.key.trim(),
        });
        persistSession(sess, true);
        storeDisplaySession(sess, {
          code: null, visitor: sess.visitor_name ?? null,
          byoai: true, byoaiProvider: input.provider,
        });
        return true;
      });
    },
    [sayError],
  );

  const submitRequest = useCallback(async (input: AccessRequestInput): Promise<boolean> => {
    return await runSubmit(setRequestState, sayError, async () => {
      const res = await fetch('/api/v1/access-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw await requestError(res);
      return true;
    });
  }, [sayError]);

  return { code, byoai, request, submitCode, submitBYOAI, submitRequest };
}

// say —— turns a rejection into the sentence the door shows (submitErrorText, or the code door's
// own wording from useCodeRefusalText).
async function runSubmit(
  setState: (s: SubmitState) => void,
  say: (e: unknown) => string,
  fn: () => Promise<boolean>,
): Promise<boolean> {
  setState({ busy: true, error: null, locked: false });
  try {
    const ok = await fn();
    setState({ busy: false, error: null, locked: false });
    return ok;
  } catch (e) {
    setState({ busy: false, error: say(e), locked: isLocked(e) });
    return false;
  }
}

// CODE_REFUSAL_KEYS —— the code refusals the visitor side already words (the picker's closed-code
// notice says the same thing in the same words). A refusal not listed here gets the door's
// generic line (useSubmitErrorText); the backend's English sentence is never shown.
type RefusalKey = 'closed.invalid' | 'closed.revoked' | 'closed.expired' | 'full';

const CODE_REFUSAL_KEYS = new Map<string, RefusalKey>([
  ['code_invalid', 'closed.invalid'],
  ['code_revoked', 'closed.revoked'],
  ['code_expired', 'closed.expired'],
  ['member_quota_reached', 'full'],
]);

function useCodeRefusalText(owner: string, sayError: (e: unknown) => string): (e: unknown) => string {
  const t = useTranslations('visitor.visitorNamePicker');
  const ownerWord = owner === '' ? t('ownerFallback') : owner;
  return useCallback(
    (e: unknown) => codeRefusalText(e, (k) => t(k, { owner: ownerWord }), sayError),
    [t, ownerWord, sayError],
  );
}

function codeRefusalText(
  e: unknown, say: (k: RefusalKey) => string, sayError: (e: unknown) => string,
): string {
  const key = CODE_REFUSAL_KEYS.get(errorCodeOf(e));
  return key === undefined ? sayError(e) : say(key);
}

// useSubmitErrorText —— a rejection in the page's language: a lock (too many tries, the check gets
// you through) has its own line; everything else the generic one. The server's English sentence
// is never shown (P-i18n); the code door's own refusals are worded by useCodeRefusalText.
function useSubmitErrorText(): (e: unknown) => string {
  const t = useTranslations('gate');
  return useCallback((e: unknown) => t(isLocked(e) ? 'lock.tooMany' : 'common.checkFailed'), [t]);
}

function errorCodeOf(e: unknown): string {
  if (typeof e !== 'object' || e === null || !('code' in e)) return '';
  return typeof e.code === 'string' ? e.code : '';
}

// requestError —— reads the error envelope from the message door (code +
// message) instead of collapsing it into a bare `submit access request:
// 429`. The backend wrote a sentence for the visitor to read explaining
// this rejection, and the previous version threw it away — so "you sent
// too many, just pass a captcha" turned into a status code nobody could
// make sense of (same family as F-A-23).
async function requestError(res: Response): Promise<Error> {
  const body: unknown = await res.json().catch(() => ({}));
  const env = envelopeOf(body);
  return Object.assign(new Error(`submit access request: ${res.status}`), {
    code: env.code, serverMessage: env.message,
  });
}

function envelopeOf(body: unknown): { code: string; message: string } {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return { code: '', message: '' };
  }
  const err: unknown = body.error;
  if (typeof err !== 'object' || err === null) return { code: '', message: '' };
  const code = 'code' in err && typeof err.code === 'string' ? err.code : '';
  const message = 'message' in err && typeof err.message === 'string' ? err.message : '';
  return { code, message };
}

// LOCK_CODES —— the rejections that mean "blocked by this gate, and a
// single captcha pass gets you through". Code redemption uses
// `code_locked`, the message door uses `request_flood` — two doors, the
// same machine (ipTally), the same way out. What's checked is the envelope's
// `code`, not the wording of the message: a check that breaks the moment
// the copy changes isn't really a check.
const LOCK_CODES = ['code_locked', 'request_flood'];

function isLocked(e: unknown): boolean {
  return LOCK_CODES.includes(errorCodeOf(e));
}
