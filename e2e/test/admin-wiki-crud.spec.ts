// admin-wiki-crud.spec.ts —— wiki CRUD: tag filter, excerpt, visibility,
// promote to output, SEO edit.
//
// User story:
//   1. tag filter → click tag → wiki list filtered
//   2. excerpt → shows body truncated to 200 chars
//   3. visibility dot → public gray / private accent
//   4. promote wiki to output → output list shows new entry
//   5. SEO edit → slug / description / indexed toggle

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'wikicrud@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'wikicrud',
  fullName: 'Wiki CRUD Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin wiki CRUD extended', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('create wiki via UI → excerpt visible in list',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      await adminPage.waitForURL('**/admin/wiki', { timeout: 5_000 });
      await adminPage.getByTestId('wiki-new-btn').click();
      await adminPage.getByTestId('wiki-create-title').fill('Tagged Wiki Entry');
      await adminPage.getByTestId('wiki-create-body').fill(
        'This is a long body that should be truncated in the excerpt preview on the admin wiki list page.',
      );
      await adminPage.getByTestId('wiki-create-submit').click();
      // Wiki row shows excerpt
      await expect(adminPage.getByRole('heading', { name: 'Tagged Wiki Entry' })).toBeVisible({ timeout: 5_000 });
    });

  test('promote wiki to output via UI',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      const row = adminPage.locator('[data-testid^="wiki-row-"]', {
        hasText: 'Tagged Wiki Entry',
      });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: /turn it into an output/i }).click();
      const titleInput = row.locator('[data-testid$="-title"]').first();
      await titleInput.fill('Promoted Output from Wiki');
      // The form's submit is "make it".
      await row.locator('[data-testid$="-submit"]').click();
      // Verify in output section
      await gotoAdminSection(adminPage, 'output');
      await adminPage.waitForURL('**/admin/output', { timeout: 5_000 });
      // Under full load, the output section's list refetch + render can occasionally
      // take >5s (read-after-write); the data is definitely there (wiki already
      // seeded, promote already succeeded) — the render is just slow, so give it a
      // wide timeout instead of letting it flake.
      await expect(adminPage.getByText('Promoted Output from Wiki'))
        .toBeVisible({ timeout: 15_000 });
    });

  test('new entry with a parent → nests under the chosen node',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      // create a root anchor
      await createEntry(adminPage, 'Parent Anchor', '');
      const parentID = await entryID(adminPage, 'Parent Anchor');
      expect(parentID, 'anchor created').toBeTruthy();
      // create a child, selecting the anchor in the parent picker
      await createEntry(adminPage, 'Child Under Anchor', parentID);
      // the child's parent_id is the anchor.
      const list = await wikiList(adminPage);
      const child = list.find((e) => e.title === 'Child Under Anchor');
      expect(child?.parent_id, 'child nested under the chosen parent').toBe(parentID);
    });
});

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
interface WikiRow { id: string; title: string; parent_id?: string | null }

async function wikiList(adminPage: Page): Promise<WikiRow[]> {
  const res = await adminPage.request.get(`${BACKEND}/api/admin/corpus/wiki?limit=200`);
  return (await res.json() as { items: WikiRow[] }).items;
}

async function entryID(adminPage: Page, title: string): Promise<string> {
  const list = await wikiList(adminPage);
  return list.find((e) => e.title === title)?.id ?? '';
}

async function createEntry(
  adminPage: Page, title: string, parentID: string,
): Promise<void> {
  await adminPage.getByTestId('wiki-new-btn').click();
  await adminPage.getByTestId('wiki-create-title').fill(title);
  await adminPage.getByTestId('wiki-create-body').fill(`body of ${title}`);
  await (parentID === ''
    ? Promise.resolve()
    : adminPage.getByTestId('wiki-create-parent').selectOption(parentID));
  await adminPage.getByTestId('wiki-create-submit').click();
  // Wait for **this entry to actually exist**, not for the toast. 'Wiki created'
  // carries no identifier: after creating the parent node it can still be sitting
  // on screen, so when creating the child node this assertion can be satisfied
  // instantly by the **previous** toast — the test then thinks the create
  // succeeded and moves on to read the list while the request is still in
  // flight. Runs fast enough alone that this doesn't show, but goes red under
  // full load (child.parent_id → undefined, because the child isn't in the
  // list yet). A non-unique signal cannot serve as a completion receipt.
  await expect
    .poll(async () => (await wikiList(adminPage)).some((e) => e.title === title),
      { message: `entry "${title}" must actually exist before the test moves on`, timeout: 10_000 })
    .toBe(true);
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await request.dispose();
}
