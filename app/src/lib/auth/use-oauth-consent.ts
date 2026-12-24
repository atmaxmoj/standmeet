// use-oauth-consent —— the consent page of OAuth on the MCP endpoint
// (docs/design/mcp-oauth-connector.md, section 6). A hosted app sent the owner's browser here; the
// owner sees who is asking and where the browser goes next, then allows or denies.
//
// The outcomes stay separate because the owner's next step differs:
//   error  —— the request never started (bad client, or the instance failed); nothing to answer
//   gone   —— the request expired or was already answered; connect again from the app
//   ready  —— show the request and take the answer
// No owner session (401) is not an outcome: the page goes to /login and comes back here.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { APIError } from '@/lib/api/api-error';

const ConsentRequestSchema = z.object({
  client_name: z.string(),
  redirect_host: z.string(),
  scopes: z.array(z.string()),
});
export type ConsentRequest = z.infer<typeof ConsentRequestSchema>;

const DecisionSchema = z.object({ redirect_to: z.string() });

export type ConsentState =
  | { kind: 'working' }
  | { kind: 'error'; code: string }
  | { kind: 'gone' }
  | { kind: 'ready'; request: ConsentRequest };

export interface ConsentHook {
  state: ConsentState;
  // failed —— the last answer did not go through; the page says so and the buttons stay.
  failed: boolean;
  decide: (allow: boolean, scopes: readonly string[]) => Promise<void>;
}

const GONE = 'oauth_request_gone';

function statusOf(e: unknown): number {
  return e instanceof APIError ? e.status : 0;
}

function codeOf(e: unknown): string {
  return e instanceof APIError ? e.code : '';
}

// loginPath —— sign in, then come back to this same request (LoginForm honours ?next=).
function loginPath(requestID: string): string {
  return `/login?next=${encodeURIComponent(`/oauth/consent?request=${requestID}`)}`;
}

// classifyLoadError —— 401 leaves for /login (the page stays on "working" until the browser
// navigates); a request that is gone says so; anything else is an instance failure.
function classifyLoadError(e: unknown, requestID: string): ConsentState {
  if (statusOf(e) === 401) {
    window.location.assign(loginPath(requestID));
    return { kind: 'working' };
  }
  return codeOf(e) === GONE ? { kind: 'gone' } : { kind: 'error', code: 'server_error' };
}

// initialState —— an error the backend put in the URL is final; no request id is the same as a
// request that never started.
function initialState(requestID: string, errorCode: string): ConsentState {
  if (errorCode !== '') return { kind: 'error', code: errorCode };
  return requestID === '' ? { kind: 'error', code: 'server_error' } : { kind: 'working' };
}

export function useOAuthConsent(requestID: string, errorCode: string): ConsentHook {
  const [state, setState] = useState<ConsentState>(() => initialState(requestID, errorCode));
  const [failed, setFailed] = useState(false);
  const loads = errorCode === '' && requestID !== '';

  const load = useCallback(async (): Promise<void> => {
    if (!loads) return;
    try {
      const request = await adminAPI.get(`/oauth/requests/${encodeURIComponent(requestID)}`, ConsentRequestSchema);
      setState({ kind: 'ready', request });
    } catch (e) {
      setState(classifyLoadError(e, requestID));
    }
  }, [loads, requestID]);
  useEffect(() => { void load(); }, [load]);

  const decide = useCallback(async (allow: boolean, scopes: readonly string[]): Promise<void> => {
    setFailed(false);
    try {
      const res = await adminAPI.post(
        `/oauth/requests/${encodeURIComponent(requestID)}/decision`, { allow, scopes }, DecisionSchema,
      );
      // The client's redirect URI: another site, so a full navigation.
      window.location.assign(res.redirect_to);
    } catch (e) {
      const gone = codeOf(e) === GONE;
      setFailed(!gone);
      gone && setState({ kind: 'gone' });
    }
  }, [requestID]);

  return { state, failed, decide };
}
