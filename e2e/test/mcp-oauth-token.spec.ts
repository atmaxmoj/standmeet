// mcp-oauth-token.spec.ts — what a hosted client can do on /mcp with the token it was given.
//
// Design: docs/design/mcp-oauth-connector.md, section 9, phase 3 (tests 13–18). Test 19 (Sigv1
// works as before) is the existing Sigv1 specs staying green.
//
// A token carries the scopes the owner granted, and a connector's ceiling is read + write: the
// tools that delete, handle credentials or upgrade the instance are not reachable with any token.

import { test, expect } from '@/fixtures/test';

import { execSQL } from '@/fixtures/instance';
import { callTool, callToolOutcome, initMCP, listTools } from '@/fixtures/mcp';
import { gotoAdminSection } from '@/fixtures/navigate';
import { backToAdmin, connect, mcpStatus } from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};
const NOTE = 'a thought sent from a hosted app';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('MCP OAuth token on /mcp', () => {
  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('a read token lists the read tools and none that write, delete or upgrade', async ({ adminPage, request }) => {
    const { tokens } = await connect(adminPage, request, 'read');

    const names = (await listTools(request, tokens.access_token, await initMCP(request, tokens.access_token)))
      .map((t) => t.name);

    expect(names).toContain('corpus.list');
    expect(names).not.toContain('corpus.create');
    expect(names).not.toContain('corpus.delete');
    expect(names).not.toContain('instance.upgrade');
  });

  test('a read token reads; a write is refused and the refusal names the write scope', async ({ adminPage, request }) => {
    const { tokens } = await connect(adminPage, request, 'read');
    const sid = await initMCP(request, tokens.access_token);

    const listed = await callToolOutcome(request, tokens.access_token, sid, 'corpus.list', { genre: 'raw' });
    expect(listed.reachable).toBe(true);
    expect(listed.isError).toBe(false);

    const refused = await callToolOutcome(request, tokens.access_token, sid, 'corpus.create',
      { genre: 'raw', body: NOTE, tags: [] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('"write" scope');
  });

  test('a read + write token creates a note the owner then sees in admin', async ({ adminPage: page, request }) => {
    const { tokens } = await connect(page, request, 'read write');
    expect(tokens.scope).toBe('read write');

    await callTool(request, tokens.access_token, await initMCP(request, tokens.access_token),
      'corpus.create', { genre: 'raw', body: NOTE, tags: [] });

    await backToAdmin(page);
    await gotoAdminSection(page, 'raw');
    await expect(page.getByText(NOTE).first()).toBeVisible();
  });

  test('asking for destructive grants read + write only', async ({ adminPage, request }) => {
    const { tokens } = await connect(adminPage, request, 'read write destructive');

    expect(tokens.scope).toBe('read write');
    const names = (await listTools(request, tokens.access_token, await initMCP(request, tokens.access_token)))
      .map((t) => t.name);
    expect(names).toContain('corpus.create');
    expect(names).not.toContain('corpus.delete');
  });

  test('a made-up token and an expired token both get 401 with the challenge', async ({ adminPage, request }) => {
    const madeUp = await mcpStatus(request, { bearer: 'smat_not-a-real-token' });
    expect(madeUp.status).toBe(401);
    expect(madeUp.challenge).toMatch(/^Bearer resource_metadata="/);

    const { tokens } = await connect(adminPage, request, 'read');
    expect((await mcpStatus(request, { bearer: tokens.access_token })).status, 'works while fresh').toBe(200);
    // An hour passes: the only way a test can age a token.
    execSQL(`UPDATE oauth_tokens SET expires_at = now() - interval '1 minute' WHERE kind = 'access'`);

    const expired = await mcpStatus(request, { bearer: tokens.access_token });
    expect(expired.status).toBe(401);
    expect(expired.challenge).toMatch(/^Bearer resource_metadata="/);
  });

  test('a real token in the query string is not accepted', async ({ adminPage, request }) => {
    const { tokens } = await connect(adminPage, request, 'read');

    const res = await mcpStatus(request, { query: `?access_token=${tokens.access_token}` });

    expect(res.status).toBe(401);
  });
});

// A hosted app asks for exactly the scope the 401 names (MCP authorization, scope selection).
// Whatever that names is all the app ever gets, so it must name everything a connector may hold.
test.describe('MCP OAuth scope a hosted app asks for', () => {
  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('asking for the scope the 401 names gives a connection that can write', async ({ adminPage, request }) => {
    const { challenge } = await mcpStatus(request, {});
    const named = /scope="([^"]*)"/.exec(challenge)?.[1] ?? '';

    const { tokens } = await connect(adminPage, request, named);

    const names = (await listTools(request, tokens.access_token, await initMCP(request, tokens.access_token)))
      .map((t) => t.name);
    expect(names).toContain('corpus.list');
    expect(names).toContain('corpus.create');
  });
});
