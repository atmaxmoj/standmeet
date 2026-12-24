// upgrade-oauth-connector.spec.ts —— old volume + new code: the deploy brings OAuth on the MCP
// endpoint (`2026-12-23-oauth-connector.sql`: oauth_clients, oauth_grants, oauth_tokens).
//
// Design: docs/design/mcp-oauth-connector.md, section 9, test 25.
//
// "Done": an instance that never had the tables gets them on restart, and a hosted client can
// then connect end to end.
//
// Method (as upgrade-keypair-tools): the tables dropped and the migration ledger forgetting the
// migration, then exactly one action: restart the backend (= deploy).

import { test, expect } from '@/fixtures/test';

import { execSQL, querySQL, restartBackend } from '@/fixtures/instance';
import { initMCP, listTools } from '@/fixtures/mcp';
import { connect, mcpStatus } from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';

const MIGRATION = '2026-12-23-oauth-connector.sql';
const OWNER = { email: 'upgradeoauth@example.com', password: 'correct-horse-battery-staple', handle: 'upgradeoauth' };

const tables = (): number => Number(querySQL(
  `SELECT count(*) FROM information_schema.tables WHERE table_name IN ('oauth_clients','oauth_grants','oauth_tokens')`,
));

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(600_000);
  await claimFreshOwner(playwright, OWNER);
});
test.afterAll(() => { restartBackend(); });

test('an old volume + a deploy → the tables arrive and a hosted client connects', async ({ adminPage, request }) => {
  execSQL('DROP TABLE IF EXISTS oauth_tokens, oauth_grants, oauth_clients');
  execSQL(`DELETE FROM schema_migrations WHERE name = '${MIGRATION}'`);
  expect(tables(), 'pre-state built').toBe(0);

  restartBackend();

  expect(tables(), 'the three tables arrived').toBe(3);
  const anonymous = await mcpStatus(request, {});
  expect(anonymous.status).toBe(401);
  expect(anonymous.challenge).toMatch(/^Bearer resource_metadata="/);
  const { tokens } = await connect(adminPage, request, 'read');
  const names = (await listTools(request, tokens.access_token, await initMCP(request, tokens.access_token)))
    .map((t) => t.name);
  expect(names).toContain('corpus.list');
});
