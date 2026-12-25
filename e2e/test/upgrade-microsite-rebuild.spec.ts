// upgrade-microsite-rebuild.spec.ts — an upgraded instance rebuilds the live microsites that are in
// an older page shell (`2026-12-25-microsite-rebuild.sql`: microsite_builds.rebuild_of, and
// `2026-12-25-microsite-shell.sql`: .shell).
//
// The SDK is not part of it: a page follows the site's (microsite-follows-the-site.spec.ts). This is
// for what a build still carries of ours, and for every page built before pages followed the site.
//
// Method (as upgrade-microsite-build-lease): publish pages, roll back to the pre-upgrade shape, then
// do exactly one thing: restart the backend (= deploy). Nobody asks for a build.

import type { APIRequestContext } from '@playwright/test';

import { test, expect } from '@/fixtures/test';
import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import {
  execSQL, findSetupToken, querySQL, resetInstance, restartBackend,
} from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { buildSettled, publishPage } from '@/fixtures/microsite-rig';
import { runPeriodicNow } from '@/fixtures/periodic';

const MIGRATIONS = "'2026-12-25-microsite-rebuild.sql', '2026-12-25-microsite-shell.sql'";
const JOB = 'microsite rebuild';
const OWNER = {
  email: 'rebuild-upgrader@example.com', password: 'correct-horse-battery-staple',
  handle: 'rebuildupgrader', fullName: 'Rebuild Upgrader',
};
const PLAIN = 'published-page';
const DRAFTED = 'page-with-a-draft';
const source = (text: string) => `export default function App() {
  return <main>${text}</main>;
}`;

const liveBuild = (slug: string): string =>
  querySQL(`SELECT live_build_id FROM microsites WHERE slug = '${slug}'`).trim();

const builds = (slug: string): number => Number(querySQL(
  `SELECT count(*) FROM microsite_builds b JOIN microsites m ON m.id = b.page_id WHERE m.slug = '${slug}'`));

test.describe('upgrade · live microsites are rebuilt by the instance itself', () => {
  test.describe.configure({ mode: 'serial', timeout: 400_000 });

  let request: APIRequestContext;
  let csrf = '';
  let mcp: { request: APIRequestContext; apiToken: string; sid: string };

  test.beforeAll(async ({ playwright }) => {
    test.setTimeout(500_000);
    resetInstance();
    request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    ({ csrf } = await loginAPI(request, OWNER.email, OWNER.password));
    await publishPage(request, csrf, PLAIN, source('PLAIN_LIVE'));
    await publishPage(request, csrf, DRAFTED, source('PUBLISHED_TEXT'));
    // A second version, built and never published.
    expect((await buildSettled(request, csrf, DRAFTED, source('UNPUBLISHED_TEXT'))).status).toBe('built');
  });

  // Safety net: a test that dies mid-run leaves the old shape behind.
  test.afterAll(async () => {
    restartBackend();
    await request.dispose();
  });

  test('old volume + a deploy → every live page is built again and served; a draft stays a draft', async () => {
    const before = { plain: liveBuild(PLAIN), drafted: liveBuild(DRAFTED) };
    execSQL('ALTER TABLE microsite_builds DROP COLUMN IF EXISTS rebuild_of, DROP COLUMN IF EXISTS shell');
    execSQL(`DELETE FROM schema_migrations WHERE name IN (${MIGRATIONS})`);

    restartBackend();

    for (const [slug, old] of [[PLAIN, before.plain], [DRAFTED, before.drafted]] as const) {
      await expect.poll(() => liveBuild(slug), {
        timeout: 240_000, intervals: [2_000], message: `${slug} still serves the old release's build`,
      }).not.toBe(old);
    }
    const page = await request.get(`/api/v1/microsites/${DRAFTED}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html, 'the published version, rebuilt').toContain('PUBLISHED_TEXT');
    expect(html, 'the draft was not published').not.toContain('UNPUBLISHED_TEXT');
    expect(querySQL(`SELECT source_files->>'App.tsx' FROM microsite_builds b
      JOIN microsites m ON m.id = b.page_id WHERE m.slug = '${DRAFTED}'
      ORDER BY b.created_at DESC LIMIT 1`), "the owner's next edit starts from the draft").toContain('UNPUBLISHED_TEXT');
    expect(querySQL(`SELECT coalesce(previous_live_build_id::text, 'none') FROM microsites
      WHERE slug = '${PLAIN}'`).trim(), 'rolling back does not lead to the old release').toBe('none');
  });

  test('the next run builds nothing again, and removes the replaced build after a day', async () => {
    const token = await createAPIToken(request, csrf, 'rebuild-runner');
    mcp = { request, apiToken: token, sid: await initMCP(request, token) };
    const [live, count] = [liveBuild(PLAIN), builds(PLAIN)];

    await runPeriodicNow(mcp, JOB);
    expect(builds(PLAIN), 'same shell: nothing queued, nothing removed yet').toBe(count);

    execSQL("UPDATE microsite_builds SET built_at = built_at - interval '2 days' WHERE rebuild_of IS NOT NULL");
    await runPeriodicNow(mcp, JOB);
    expect(builds(PLAIN), 'the replaced build is gone').toBe(count - 1);
    expect(liveBuild(PLAIN)).toBe(live);
    expect((await request.get(`/api/v1/microsites/${PLAIN}`)).status(), 'the page still serves').toBe(200);
  });
});
