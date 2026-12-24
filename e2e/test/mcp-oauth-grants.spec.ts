// mcp-oauth-grants.spec.ts — the owner sees which hosted apps can reach the instance, and can cut
// one off.
//
// Design: docs/design/mcp-oauth-connector.md, section 9, phase 4 (tests 20–21).

import { test, expect } from '@/fixtures/test';

import { gotoAdminSection } from '@/fixtures/navigate';
import {
  CLIENT_REDIRECT, backToAdmin, clientSite, connect, exchangeCode, mcpStatus, pkce, registerClient,
  sendToAuthorize, tokenRequest,
} from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';
import { APP_BASE } from '@/fixtures/stack';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};
const APP_NAME = 'Hosted Notes App';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('MCP OAuth grants in admin', () => {
  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('a connected app is listed with its scopes; revoking it kills its tokens at once', async ({ adminPage: page, request }) => {
    const { tokens, clientId } = await connect(page, request, 'read write', APP_NAME);
    expect((await mcpStatus(request, { bearer: tokens.access_token })).status).toBe(200);

    await backToAdmin(page);
    await gotoAdminSection(page, 'api-mcp');
    const panel = page.getByTestId('oauth-grants-panel');
    // The address the owner pastes into the app: the instance's public MCP URL.
    await expect(page.getByTestId('oauth-connect-address').locator('code')).toHaveText(`${APP_BASE}/mcp`);
    await expect(panel.getByText(APP_NAME)).toBeVisible();
    await expect(page.getByTestId(`oauth-grant-scopes-${APP_NAME}`)).toContainText(/read/i);
    await expect(page.getByTestId(`oauth-grant-scopes-${APP_NAME}`)).toContainText(/write/i);

    await page.getByTestId(`oauth-grant-revoke-${APP_NAME}`).click();
    await page.getByTestId(`oauth-grant-revoke-${APP_NAME}-confirm`).click();
    await expect(panel.getByText(APP_NAME)).toHaveCount(0);

    expect((await mcpStatus(request, { bearer: tokens.access_token })).status, 'the access token is dead').toBe(401);
    const refreshed = await tokenRequest(request, {
      grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId,
    });
    expect(refreshed.status).toBe(400);
    expect(refreshed.body.error).toBe('invalid_grant');
  });

  test('the owner may grant less than was asked: write unticked gives a read-only token', async ({ adminPage: page, request }) => {
    const clientId = await registerClient(request, 'Curious App');
    const proof = pkce();
    const site = await clientSite(page, new URL(CLIENT_REDIRECT).origin);

    await sendToAuthorize(page, { clientId, challenge: proof.challenge, scope: 'read write' });
    await expect(page.getByTestId('oauth-consent-scopes')).toContainText(/write/i);
    await page.getByTestId('oauth-consent-write').uncheck();
    await expect(page.getByTestId('oauth-consent-scopes')).not.toContainText(/write/i);
    await page.getByTestId('oauth-consent-allow').click();

    const code = (await site.landed()).searchParams.get('code') ?? '';
    const answer = await exchangeCode(request, { code, verifier: proof.verifier, clientId });
    expect(answer.body.scope).toBe('read');
    await backToAdmin(page);
    await gotoAdminSection(page, 'api-mcp');
    await expect(page.getByTestId('oauth-grant-scopes-Curious App')).not.toContainText(/write/i);
  });
});
