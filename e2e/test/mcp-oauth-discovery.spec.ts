// mcp-oauth-discovery.spec.ts — a hosted MCP client can find out how to sign in.
//
// Design: docs/design/mcp-oauth-connector.md, section 9, phase 1 (tests 1–4).
//
// A hosted chat app (claude.ai, ChatGPT, the Gemini app) holds no owner key. It calls /mcp with no
// credential, reads where to sign in from the 401, and then reads two metadata documents. These
// tests walk those same steps and nothing else: they read no implementation detail.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const PUBLIC_URL = 'https://owner.example.test';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};

const JSON_HEADERS = {
  Accept: 'application/json, text/event-stream',
  'Content-Type': 'application/json',
};

const INITIALIZE = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: {
    protocolVersion: '2025-06-18', capabilities: {},
    clientInfo: { name: 'e2e-hosted-client', version: '1' },
  },
};

test.describe('MCP OAuth discovery', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
      publicUrl: PUBLIC_URL,
    });
    await request.dispose();
  });

  test('a call with no credential gets 401 and says where the metadata is', async ({ request }) => {
    const res = await request.post(`${BACKEND}/mcp`, { headers: JSON_HEADERS, data: INITIALIZE });

    expect(res.status()).toBe(401);
    const challenge = res.headers()['www-authenticate'] ?? '';
    expect(challenge).toMatch(/^Bearer /);
    expect(resourceMetadataUrl(challenge)).toBe(
      `${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp`,
    );
  });

  test('the metadata the 401 points at names this instance as the token issuer', async ({ request }) => {
    const res = await request.post(`${BACKEND}/mcp`, { headers: JSON_HEADERS, data: INITIALIZE });
    const url = resourceMetadataUrl(res.headers()['www-authenticate'] ?? '');

    const doc = await getJson(request, pathOf(url));

    expect(doc['resource']).toBe(`${PUBLIC_URL}/mcp`);
    expect(doc['authorization_servers']).toEqual([PUBLIC_URL]);
    expect(doc['scopes_supported']).toEqual(['read', 'write']);
  });

  test('both well-known forms of the resource metadata are the same document', async ({ request }) => {
    const root = await getJson(request, '/.well-known/oauth-protected-resource');
    const withPath = await getJson(request, '/.well-known/oauth-protected-resource/mcp');

    expect(root['resource']).toBe(`${PUBLIC_URL}/mcp`);
    expect(withPath).toEqual(root);
  });

  test('the authorization server metadata has what Claude and ChatGPT need', async ({ request }) => {
    const doc = await getJson(request, '/.well-known/oauth-authorization-server');

    expect(doc['issuer']).toBe(PUBLIC_URL);
    expect(doc['authorization_endpoint']).toBe(`${PUBLIC_URL}/oauth/authorize`);
    expect(doc['token_endpoint']).toBe(`${PUBLIC_URL}/oauth/token`);
    expect(doc['registration_endpoint']).toBe(`${PUBLIC_URL}/oauth/register`);
    expect(doc['code_challenge_methods_supported']).toEqual(['S256']);
    expect(doc['token_endpoint_auth_methods_supported']).toEqual(['none']);
    expect(doc['client_id_metadata_document_supported']).toBe(true);
    expect(doc['authorization_response_iss_parameter_supported']).toBe(true);
    expect(doc['grant_types_supported']).toEqual(['authorization_code', 'refresh_token']);
  });

  test('a token in the query string is not a credential', async ({ request }) => {
    const res = await request.post(`${BACKEND}/mcp?access_token=anything`, {
      headers: JSON_HEADERS, data: INITIALIZE,
    });

    expect(res.status()).toBe(401);
    expect(res.headers()['www-authenticate'] ?? '').toMatch(/^Bearer /);
  });
});

// resourceMetadataUrl —— the resource_metadata parameter of a Bearer challenge, or '' when absent.
function resourceMetadataUrl(challenge: string): string {
  return /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? '';
}

// pathOf —— the path of a URL on the instance's public origin. The spec reaches the backend
// directly, so it asks the backend for the path the public URL names.
function pathOf(url: string): string {
  return url === '' ? '/missing-resource-metadata' : new URL(url).pathname;
}

async function getJson(
  request: APIRequestContext, path: string,
): Promise<Record<string, unknown>> {
  const res = await request.get(`${BACKEND}${path}`);
  expect(res.status(), `GET ${path}`).toBe(200);
  expect(res.headers()['content-type'] ?? '').toContain('application/json');
  return await res.json() as Record<string, unknown>;
}
