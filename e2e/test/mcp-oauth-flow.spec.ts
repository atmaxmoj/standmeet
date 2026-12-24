// mcp-oauth-flow.spec.ts — a hosted MCP client gets tokens, and only with the owner's consent.
//
// Design: docs/design/mcp-oauth-connector.md, section 9, phase 2 (tests 5–12).
//
// The spec plays the hosted client (register, authorize, exchange, refresh) over the public
// endpoints, and drives the owner's browser for the part only the owner can do: sign in, read the
// consent page, press Allow or Deny.

import { test, expect } from '@/fixtures/test';

import {
  CLIENT_REDIRECT, clientSite, exchangeCode, obtainCode, pkce, registerClient, sendToAuthorize,
  tokenRequest,
} from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';
import { APP_BASE } from '@/fixtures/stack';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};
const CLIENT_ORIGIN = new URL(CLIENT_REDIRECT).origin;

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.beforeAll(async ({ playwright }) => {
  await claimFreshOwner(playwright, OWNER);
});

test.describe('MCP OAuth flow: consent, code, tokens', () => {
  test('the owner signs in, sees who is asking, allows: the client gets a code', async ({ page, request }) => {
    const clientId = await registerClient(request, 'Hosted App');
    const site = await clientSite(page, CLIENT_ORIGIN);

    await sendToAuthorize(page, { clientId, challenge: pkce().challenge, state: 'abc-123' });
    // No owner session yet: the login page comes first and returns to the consent page. Wait for
    // that page to finish loading before typing: text typed into the server HTML is lost when
    // the form hydrates.
    await page.waitForURL('**/login?next=*', { timeout: 15_000 });
    await page.getByTestId('email').fill(OWNER.email);
    await page.getByTestId('password').fill(OWNER.password);
    await page.getByTestId('submit').click();

    await expect(page.getByTestId('oauth-consent-client')).toContainText('Hosted App');
    await expect(page.getByTestId('oauth-consent-redirect-host')).toContainText('client.example.test');
    await page.getByTestId('oauth-consent-allow').click();

    const landed = await site.landed();
    expect(landed.searchParams.get('code')).toBeTruthy();
    expect(landed.searchParams.get('state')).toBe('abc-123');
    expect(landed.searchParams.get('iss')).toBe(APP_BASE);
  });

  test('the code and the right verifier buy an access token and a refresh token', async ({ adminPage, request }) => {
    const issued = await obtainCode(adminPage, request, 'read');

    const answer = await exchangeCode(request, issued);

    expect(answer.status).toBe(200);
    expect(answer.body.access_token).toBeTruthy();
    expect(answer.body.refresh_token).toBeTruthy();
    expect(answer.body.token_type).toBe('Bearer');
    expect(answer.body.expires_in).toBe(3600);
    expect(answer.body.scope).toBe('read');
  });

  test('a wrong verifier buys nothing', async ({ adminPage, request }) => {
    const issued = await obtainCode(adminPage, request, 'read');

    const answer = await exchangeCode(request, { ...issued, verifier: pkce().verifier });

    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe('invalid_grant');
    expect(answer.body.access_token).toBeUndefined();
  });

  test('a code works once', async ({ adminPage, request }) => {
    const issued = await obtainCode(adminPage, request, 'read');
    expect((await exchangeCode(request, issued)).status).toBe(200);

    const second = await exchangeCode(request, issued);

    expect(second.status).toBe(400);
    expect(second.body.error).toBe('invalid_grant');
  });
});

test.describe('MCP OAuth flow: redirect URIs, deny, refresh', () => {
  test('a redirect URI the client did not register is never visited', async ({ adminPage: page, request }) => {
    const clientId = await registerClient(request, 'Hosted App');
    const elsewhere = await clientSite(page, 'https://elsewhere.example.test');

    await sendToAuthorize(page, {
      clientId, challenge: pkce().challenge, redirectUri: 'https://elsewhere.example.test/callback',
    });

    await expect(page.getByTestId('oauth-consent-error')).toBeVisible();
    await expect(page.getByTestId('oauth-consent-allow')).toHaveCount(0);
    expect(elsewhere.hits).toEqual([]);
  });

  test('deny sends the client an access_denied, with its state and the issuer', async ({ adminPage: page, request }) => {
    const clientId = await registerClient(request, 'Hosted App');
    const site = await clientSite(page, CLIENT_ORIGIN);

    await sendToAuthorize(page, { clientId, challenge: pkce().challenge, state: 'deny-7' });
    await page.getByTestId('oauth-consent-deny').click();

    const landed = await site.landed();
    expect(landed.searchParams.get('error')).toBe('access_denied');
    expect(landed.searchParams.get('code')).toBeNull();
    expect(landed.searchParams.get('state')).toBe('deny-7');
    expect(landed.searchParams.get('iss')).toBe(APP_BASE);
  });

  test('a local client registered on loopback may come back on any port', async ({ adminPage: page, request }) => {
    const clientId = await registerClient(request, 'Local Harness', ['http://localhost/callback']);
    const site = await clientSite(page, 'http://localhost:38291');

    await sendToAuthorize(page, {
      clientId, challenge: pkce().challenge, redirectUri: 'http://localhost:38291/callback',
    });
    await page.getByTestId('oauth-consent-allow').click();

    const landed = await site.landed();
    expect(landed.pathname).toBe('/callback');
    expect(landed.searchParams.get('code')).toBeTruthy();
  });

  test('a refresh rotates the refresh token; a second use of the old one kills the grant', async ({ adminPage, request }) => {
    const issued = await obtainCode(adminPage, request, 'read');
    const first = (await exchangeCode(request, issued)).body;
    const refresh = (token: string | undefined) => tokenRequest(request, {
      grant_type: 'refresh_token', refresh_token: token ?? '', client_id: issued.clientId,
    });

    const rotated = await refresh(first.refresh_token);
    expect(rotated.status).toBe(200);
    expect(rotated.body.access_token).toBeTruthy();
    expect(rotated.body.refresh_token).not.toBe(first.refresh_token);

    const replay = await refresh(first.refresh_token);
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe('invalid_grant');

    const afterReplay = await refresh(rotated.body.refresh_token);
    expect(afterReplay.status, 'the replay revoked the whole grant').toBe(400);
    expect(afterReplay.body.error).toBe('invalid_grant');
  });
});
