// upgrade-page-when-code-gone.spec.ts — an old volume + new code: the deploy carries
// `2026-12-30-page-when-code-gone.sql` (the default of "open without an access code" no longer
// counts only ACTIVE codes; access_codes gains page_on_code_gone).
//
// The live instance had pages whose only code was already revoked, and they were public. The
// upgrade must close them with no row written and no page removed; a page that never had a code
// stays open.
//
// Method (mirrors upgrade-microsite-access): build that state, roll the database back to the real
// pre-upgrade shape — the old function body, no column, no ledger row — then restart the backend
// (= deploy). The migration arrives through the real mechanism, never applied by the test.
//
// Serial (workers:1): the DB is briefly in the old shape mid-run. Do not parallelize.

import { test, expect } from '@/fixtures/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { createMicrosite } from '@/fixtures/admin-mutations';
import { createCode, revokeCode } from '@/fixtures/codes';
import {
  execSQL, findSetupToken, querySQL, resetInstance, restartBackend,
} from '@/fixtures/instance';
import { bindCodeToPage } from '@/fixtures/microsite-rig';
import { gotoAdminSection } from '@/fixtures/navigate';

const MIGRATION = '2026-12-30-page-when-code-gone.sql';
const COLUMN = 'page_on_code_gone';
const WITHDRAWN = 'withdrawn-cover';
const NEVER_BOUND = 'notes';

const OWNER = {
  email: 'code-gone-upgrader@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'codegoneupgrader',
  fullName: 'Code Gone Upgrader',
};

// The function as the previous release defined it (2026-09-28-microsite-access.sql). Its body is a
// plain string literal, on one line: execSQL passes it through a shell inside double quotes, where
// dollar quoting would be expanded.
const OLD_FUNCTION = 'CREATE OR REPLACE FUNCTION microsite_opens_without_code(page uuid) '
  + "RETURNS boolean LANGUAGE sql STABLE AS 'SELECT COALESCE("
  + '(SELECT ma.open_without_code FROM microsite_access ma WHERE ma.page_id = page), '
  + 'NOT EXISTS (SELECT 1 FROM access_codes ac '
  + "WHERE ac.microsite_id = page AND ac.status = ''active''))'";

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

const count = (sql: string): number => Number(querySQL(sql));
const opens = (slug: string): string =>
  querySQL(`SELECT microsite_opens_without_code(id) FROM microsites WHERE slug = '${slug}'`).trim();

test.describe('upgrade · a page whose code was already revoked comes out closed', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  test.beforeAll(async ({ playwright }) => {
    const request = await playwright.request.newContext();
    resetInstance();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    for (const slug of [WITHDRAWN, NEVER_BOUND]) await createMicrosite(request, csrf, { slug, title: slug });
    const code = await createCode(request, csrf, { code: 'GONE-UPG', label: 'withdrawn' });
    // "keep": this spec is about the page that is still there, as the live instance's pages were.
    await bindCodeToPage(request, csrf, code.id, WITHDRAWN, 'keep');
    await revokeCode(request, csrf, code.id);
    await request.dispose();
  });

  // Safety net: if a test dies mid-run the DB is left in the old shape; one more restart fixes it.
  test.afterAll(() => { restartBackend(); });

  test('an old volume with a page whose code is revoked + a deploy → the page is closed', () => {
    // Roll back to the pre-upgrade shape — it must actually take effect, or this is a fake,
    // permanently-green upgrade test.
    execSQL(OLD_FUNCTION);
    execSQL(`ALTER TABLE access_codes DROP COLUMN IF EXISTS ${COLUMN}`);
    execSQL(`DELETE FROM schema_migrations WHERE name = '${MIGRATION}'`);
    expect(opens(WITHDRAWN), 'pre-state not built: the old rule must call this page open').toBe('t');
    expect(count(`SELECT count(*) FROM information_schema.columns WHERE column_name='${COLUMN}'`),
      'pre-state not built: the column is still there').toBe(0);

    // Upgrade = deploy. No other action.
    restartBackend();

    expect(count(`SELECT count(*) FROM schema_migrations WHERE name = '${MIGRATION}'`)).toBe(1);
    expect(count(`SELECT count(*) FROM information_schema.columns WHERE column_name='${COLUMN}'`)).toBe(1);
    expect(opens(WITHDRAWN), 'the page that lost its code is closed').toBe('f');
    expect(opens(NEVER_BOUND), 'the page that never had a code stays open').toBe('t');
    expect(count('SELECT count(*) FROM microsite_access'), 'the upgrade writes no choice for the owner').toBe(0);
    expect(count(`SELECT count(*) FROM microsites WHERE status = 'deleted'`), 'the upgrade removes no page').toBe(0);
  });

  test('…and the owner sees it so: the switch is off for that page, on for the other',
    async ({ adminPage: page }) => {
      await gotoAdminSection(page, 'microsites');
      await expect(page.getByTestId(`microsite-without-code-${WITHDRAWN}`),
        'the page that lost its code').toHaveAttribute('aria-checked', 'false');
      await expect(page.getByTestId(`microsite-without-code-${NEVER_BOUND}`),
        'the page that never had a code').toHaveAttribute('aria-checked', 'true');
    });
});
