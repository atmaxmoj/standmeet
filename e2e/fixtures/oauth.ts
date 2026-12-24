// oauth.ts —— a hosted MCP client, as the instance sees one (docs/design/mcp-oauth-connector.md).
//
// A hosted chat app does four things: it registers, it sends the owner's browser to
// /oauth/authorize, it receives the browser back on its own redirect URI, and it exchanges the
// code for tokens. These helpers do exactly those four over the public endpoints. The owner's
// part (sign in, read the consent page, press Allow or Deny) is driven in the browser by the spec.

import { createHash, randomBytes } from 'node:crypto';

import type { APIRequestContext, Page } from '@playwright/test';

import { APP_BASE, BACKEND } from '@/fixtures/stack';

// CLIENT_REDIRECT —— the hosted client's own callback. Nothing listens there: clientSite answers
// it inside the browser, so the spec sees what a real client's server would receive.
export const CLIENT_REDIRECT = 'https://client.example.test/callback';

export interface Pkce { verifier: string; challenge: string }

// pkce —— a verifier and its S256 challenge (RFC 7636).
export function pkce(): Pkce {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

// registerClient —— Dynamic Client Registration; returns the client_id.
export async function registerClient(
  request: APIRequestContext, name: string, redirectUris: string[] = [CLIENT_REDIRECT],
): Promise<string> {
  const res = await request.post(`${BACKEND}/oauth/register`, {
    data: { client_name: name, redirect_uris: redirectUris },
  });
  if (res.status() !== 201) throw new Error(`register client: ${res.status()} ${await res.text()}`);
  return (await res.json() as { client_id: string }).client_id;
}

export interface AuthorizeAsk {
  clientId: string;
  challenge: string;
  redirectUri?: string;
  scope?: string;
  state?: string;
}

// authorizeURL —— where the client sends the owner's browser. On the app origin: the instance is
// one origin to a client, and the consent page lives there.
function authorizeURL(ask: AuthorizeAsk): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: ask.clientId,
    redirect_uri: ask.redirectUri ?? CLIENT_REDIRECT,
    code_challenge: ask.challenge,
    code_challenge_method: 'S256',
    scope: ask.scope ?? 'read',
    state: ask.state ?? 'state-123',
    resource: `${APP_BASE}/mcp`,
  });
  return `${APP_BASE}/oauth/authorize?${q.toString()}`;
}

// sendToAuthorize —— the client sends the owner's browser to /oauth/authorize.
export async function sendToAuthorize(page: Page, ask: AuthorizeAsk): Promise<void> {
  await page.goto(authorizeURL(ask));
}

// backToAdmin —— the owner leaves the client's site and opens the instance's admin again.
export async function backToAdmin(page: Page): Promise<void> {
  await page.goto(`${APP_BASE}/admin`);
}

export interface ClientSite {
  // hits —— every URL the browser asked the client's origin for.
  hits: string[];
  // landed —— waits until the browser is on the client's origin; returns that URL.
  landed: () => Promise<URL>;
}

// clientSite —— stands in for the client's web server at `origin`: answers any request to it and
// records the URL.
export async function clientSite(page: Page, origin: string): Promise<ClientSite> {
  const hits: string[] = [];
  await page.route(`${origin}/**`, async (route) => {
    hits.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>client received the redirect</h1>' });
  });
  return {
    hits,
    landed: async () => {
      await page.waitForURL((u) => u.origin === origin, { timeout: 15_000 });
      return new URL(page.url());
    },
  };
}

interface Tokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
}

export interface TokenAnswer { status: number; body: Partial<Tokens> & { error?: string } }

// tokenRequest —— POST /oauth/token, form-encoded, as the client's server sends it.
export async function tokenRequest(
  request: APIRequestContext, form: Record<string, string>,
): Promise<TokenAnswer> {
  const res = await request.post(`${BACKEND}/oauth/token`, { form });
  return { status: res.status(), body: await res.json() as TokenAnswer['body'] };
}

// exchangeCode —— the authorization_code grant.
export async function exchangeCode(
  request: APIRequestContext,
  p: { code: string; verifier: string; clientId: string; redirectUri?: string },
): Promise<TokenAnswer> {
  return tokenRequest(request, {
    grant_type: 'authorization_code',
    code: p.code,
    code_verifier: p.verifier,
    client_id: p.clientId,
    redirect_uri: p.redirectUri ?? CLIENT_REDIRECT,
    resource: `${APP_BASE}/mcp`,
  });
}

export interface IssuedCode { code: string; verifier: string; clientId: string; landed: URL }

// obtainCode —— up to the code: register, authorize, a signed-in owner presses Allow, the browser
// lands on the client. `page` must already hold the owner's session.
export async function obtainCode(
  page: Page, request: APIRequestContext, scope: string, clientName = 'Hosted App',
): Promise<IssuedCode> {
  const clientId = await registerClient(request, clientName);
  const proof = pkce();
  const site = await clientSite(page, new URL(CLIENT_REDIRECT).origin);
  await sendToAuthorize(page, { clientId, challenge: proof.challenge, scope });
  await page.getByTestId('oauth-consent-allow').click();
  const landed = await site.landed();
  return { code: landed.searchParams.get('code') ?? '', verifier: proof.verifier, clientId, landed };
}

export interface Connection { tokens: Tokens; clientId: string }

// connect —— the whole flow: obtainCode, then the exchange.
export async function connect(
  page: Page, request: APIRequestContext, scope: string, clientName = 'Hosted App',
): Promise<Connection> {
  const issued = await obtainCode(page, request, scope, clientName);
  const answer = await exchangeCode(request, issued);
  if (answer.status !== 200) throw new Error(`token exchange: ${answer.status} ${JSON.stringify(answer.body)}`);
  return { tokens: answer.body as Tokens, clientId: issued.clientId };
}

// mcpStatus —— one raw call to /mcp with exactly the given credential placement; for the cases
// where the answer is a refusal and the helpers in mcp.ts would throw.
export async function mcpStatus(
  request: APIRequestContext, opts: { bearer?: string; query?: string },
): Promise<{ status: number; challenge: string }> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json',
  };
  if (opts.bearer) headers['Authorization'] = `Bearer ${opts.bearer}`;
  const res = await request.post(`${BACKEND}/mcp${opts.query ?? ''}`, {
    headers,
    data: {
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e-hosted-client', version: '1' } },
    },
  });
  return { status: res.status(), challenge: res.headers()['www-authenticate'] ?? '' };
}
