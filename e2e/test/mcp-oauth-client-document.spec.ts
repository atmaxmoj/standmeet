// mcp-oauth-client-document.spec.ts — a client that identifies itself with a Client ID Metadata
// Document: its client_id is a URL, and the instance reads who it is from there.
//
// Design: docs/design/mcp-oauth-connector.md, section 9, phase 5 (tests 22–24).
//
// The documents are served by the e2e mock host (mock-stack/job-board, /oauth-client/*), which
// the claim lists as an internal host; that is the only reason an http URL is accepted here.

import { test, expect } from '@/fixtures/test';

import { clientSite, pkce, sendToAuthorize } from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};
// The address the backend reaches the mock host at, inside the stack.
const DOCS = 'http://external-mock:9000/oauth-client';
const DOC_REDIRECT = 'https://documented.example.test/callback';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('MCP OAuth client metadata document', () => {
  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('a valid document: the consent page shows the name the document gives', async ({ adminPage: page }) => {
    await sendToAuthorize(page, {
      clientId: `${DOCS}/valid.json`, challenge: pkce().challenge, redirectUri: DOC_REDIRECT,
    });

    await expect(page.getByTestId('oauth-consent-client')).toContainText('Documented Hosted App');
    await expect(page.getByTestId('oauth-consent-redirect-host')).toContainText('documented.example.test');
  });

  test('a document that names another client_id is refused, and nothing is sent to its redirect', async ({ adminPage: page }) => {
    const site = await clientSite(page, new URL(DOC_REDIRECT).origin);

    await sendToAuthorize(page, {
      clientId: `${DOCS}/wrong-id.json`, challenge: pkce().challenge, redirectUri: DOC_REDIRECT,
    });

    await expect(page.getByTestId('oauth-consent-error')).toBeVisible();
    await expect(page.getByTestId('oauth-consent-allow')).toHaveCount(0);
    expect(site.hits).toEqual([]);
  });

  test('a client_id on a private address is refused', async ({ adminPage: page }) => {
    const site = await clientSite(page, new URL(DOC_REDIRECT).origin);

    await sendToAuthorize(page, {
      clientId: 'https://10.0.0.7/client.json', challenge: pkce().challenge, redirectUri: DOC_REDIRECT,
    });

    await expect(page.getByTestId('oauth-consent-error')).toBeVisible();
    expect(site.hits).toEqual([]);
  });
});
