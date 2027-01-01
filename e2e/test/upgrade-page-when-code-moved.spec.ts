// upgrade-page-when-code-moved.spec.ts — an old volume + new code: the deploy carries
// `2026-12-31-page-when-code-moved.sql` (a code that leaves a page records the page as closed).
//
// Method (mirrors upgrade-page-when-code-gone): roll the database back to the real pre-upgrade
// shape — no triggers, no function, no ledger row — show that a moved code opens its old page
// there, then restart the backend (= deploy). The migration arrives through the real mechanism,
// never applied by the test.
//
// Serial (workers:1): the DB is briefly in the old shape mid-run. Do not parallelize.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { createMicrosite } from '@/fixtures/admin-mutations';
import { createCode } from '@/fixtures/codes';
import {
  execSQL, findSetupToken, querySQL, resetInstance, restartBackend,
} from '@/fixtures/instance';
import { bindCodeToPage } from '@/fixtures/microsite-rig';

const MIGRATION = '2026-12-31-page-when-code-moved.sql';
const FUNC = 'microsite_closed_when_code_leaves';

const OWNER = {
  email: 'code-moved-upgrader@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'codemovedupgrader',
  fullName: 'Code Moved Upgrader',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

const count = (sql: string): number => Number(querySQL(sql));
const opens = (slug: string): string =>
  querySQL(`SELECT microsite_opens_without_code(id) FROM microsites WHERE slug = '${slug}'`).trim();

let request: APIRequestContext;
let csrf = '';

test.describe('upgrade · after the deploy a code that leaves a page closes it', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext();
    resetInstance();
    await claim(request, findSetupToken(), OWNER);
    csrf = (await loginAPI(request, OWNER.email, OWNER.password)).csrf;
    for (const slug of ['before-a', 'before-b', 'after-a', 'after-b']) {
      await createMicrosite(request, csrf, { slug, title: slug });
    }
  });

  // Safety net: if a test dies mid-run the DB is left in the old shape; one more restart fixes it.
  test.afterAll(async () => { restartBackend(); await request.dispose(); });

  test('an old volume + a deploy → a code moved after the deploy leaves its page closed', async () => {
    // Roll back to the pre-upgrade shape — it must actually take effect, or this is a fake,
    // permanently-green upgrade test.
    execSQL('DROP TRIGGER IF EXISTS access_codes_page_left_upd ON access_codes');
    execSQL('DROP TRIGGER IF EXISTS access_codes_page_left_del ON access_codes');
    execSQL(`DROP FUNCTION IF EXISTS ${FUNC}()`);
    execSQL(`DELETE FROM schema_migrations WHERE name = '${MIGRATION}'`);
    const old = await createCode(request, csrf, { code: 'MOVE-OLD', label: 'old' });
    await bindCodeToPage(request, csrf, old.id, 'before-a', 'keep');
    await bindCodeToPage(request, csrf, old.id, 'before-b', 'keep');
    expect(opens('before-a'), 'pre-state not built: the old shape must open the page its code left').toBe('t');

    // Upgrade = deploy. No other action.
    restartBackend();
    csrf = (await loginAPI(request, OWNER.email, OWNER.password)).csrf;

    expect(count(`SELECT count(*) FROM schema_migrations WHERE name = '${MIGRATION}'`)).toBe(1);
    const fresh = await createCode(request, csrf, { code: 'MOVE-NEW', label: 'new' });
    await bindCodeToPage(request, csrf, fresh.id, 'after-a', 'keep');
    await bindCodeToPage(request, csrf, fresh.id, 'after-b', 'keep');
    expect(opens('after-a'), 'the page its code left is closed').toBe('f');
    expect(opens('after-b'), 'the page that holds the code is closed').toBe('f');
    expect(count(`SELECT count(*) FROM microsites WHERE status = 'deleted'`), 'the upgrade removes no page').toBe(0);
  });
});
