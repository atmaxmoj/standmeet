// upgrade-write-rules.spec.ts —— old volume + new code: the deploy brings the writing rules
// (`2026-12-24-write-rules.sql`: write_rules, write_rule_log).
//
// Design: docs/design/writing-guides-and-rules.md; test 7.
//
// "Done": an instance that never had the tables gets them on restart, and a rule then stores and
// refuses a write.
//
// Method (as upgrade-oauth-connector): the tables dropped and the migration ledger forgetting the
// migration, then exactly one action: restart the backend (= deploy).

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { execSQL, querySQL, restartBackend } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { openSession, refusal, setRule, type Session } from '@/fixtures/rules';

const MIGRATION = '2026-12-24-write-rules.sql';
const OWNER = {
  email: 'upgraderules@example.com', password: 'correct-horse-battery-staple',
  handle: 'upgraderules', fullName: 'Upgrade Rules Owner',
};

const tables = (): number => Number(querySQL(
  `SELECT count(*) FROM information_schema.tables WHERE table_name IN ('write_rules','write_rule_log')`,
));

let api: APIRequestContext;
let s: Session;

test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(600_000);
  api = await playwright.request.newContext();
  s = await openSession(api, OWNER);
});
test.afterAll(async () => {
  await api.dispose();
  restartBackend();
});

test('an old volume + a deploy → the tables arrive and a rule refuses a write', async () => {
  execSQL('DROP TABLE IF EXISTS write_rule_log, write_rules');
  execSQL(`DELETE FROM schema_migrations WHERE name = '${MIGRATION}'`);
  expect(tables(), 'pre-state built').toBe(0);

  restartBackend();

  expect(tables(), 'the two tables arrived').toBe(2);
  s = { ...s, sid: await initMCP(api, s.token) };
  await setRule(s, {
    id: 'no-closer', kind: 'forbid', surfaces: ['wiki'], level: 'hard',
    message: 'Delete it.', spec: { phrases: ['in conclusion'] },
  });
  const err = await refusal(s, 'corpus.create', { genre: 'wiki', title: 'After', body: 'So, in conclusion, yes.' });
  expect(err).toContain('no-closer');
});
