// corpus-publish-label.spec.ts — the switch that decides "is this entry public" must be
// labelled as a publish switch, and every "who can read" control tells the truth.
//
// The entry editor has no control actually named publish. The checkbox that writes
// `published` lives inside SEOEditor, and its label reads "include in sitemap.xml (let
// search engines find this)" — that names a **consequence**, not the **concept**.
// Unchecking it isn't "keep Google from finding this", it's taking this public page down
// entirely, silently dropping it from the homepage's pin list along the way
// (page-corpus-pinning's invariant).
//
// The owner has already confirmed this is **one** concept (SEO rides along with
// published), and also confirmed it has nothing to do with retrieval — retrieval is
// governed by the role's corpus glob + citable. So this isn't a schema problem, it's a
// labelling problem.
//
// What's asserted is that the label names the concept, not what it looks like.
//
// The product stores two reach states (published or not), so the controls offer exactly those two
// and nothing is drawn that the product does not hold (W1 W6 H5 H6 H7 of the placeholder acceptance).

import type { APIRequestContext, Page } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { seedWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { gotoAdminSection } from '@/fixtures/navigate';
import { BACKEND } from '@/fixtures/stack';
import { test, expect } from '@/fixtures/test';

const OWNER = {
  email: 'publabel@example.com', password: 'correct-horse-battery-staple',
  handle: 'publabel', fullName: 'Pub Label Owner',
};

const TITLE = 'Publish Label Probe';
const ids: Record<string, string> = {};
let mcp: { request: APIRequestContext; token: string; sid: string };

// wiki —— a note made the way the owner's AI makes one: a raw dump, promoted (optionally under a parent).
async function wiki(title: string, parent = '', published = false): Promise<string> {
  const { request, token, sid } = mcp;
  const raw = await callTool<{ id: string }>(request, token, sid, 'corpus.create',
    { genre: 'raw', body: `${title} body`, source: 'mcp:e2e', tags: [] });
  const made = await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'raw', id: raw.id, title, ...(parent === '' ? {} : { parent_id: parent }) });
  if (published) {
    await callTool(request, token, sid, 'seo.set_entry_seo', { genre: 'wiki', id: made.id, excerpt: '', published: true });
  }
  return made.id;
}

const noteRow = (page: Page, title: string) =>
  page.locator('[data-testid^="wiki-row-"]', { hasText: title });

// openGrid —— the card wall lists every note at once; the tree loads children on demand.
async function openGrid(page: Page): Promise<void> {
  await gotoAdminSection(page, 'wiki');
  await page.getByTestId('corpus-view-grid').click();
}

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.beforeAll(async ({ playwright }) => {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'pub-label-seed');
  const sid = await initMCP(request, token);
  mcp = { request, token, sid };
  await seedWiki(request, token, sid, { title: TITLE, body: 'a body worth publishing' });
  // A note everyone can read under a parent only codes can read, and under a parent everyone can read.
  ids['pCodes'] = await wiki('Parent codes only');
  await wiki('Child everyone under codes', ids['pCodes'], true);
  ids['pAll'] = await wiki('Parent everyone', '', true);
  await wiki('Child everyone under everyone', ids['pAll'], true);
  const source = await wiki('Note to promote');
  ids['output'] = (await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'wiki', id: source, title: 'An output piece', body: 'output body' })).id;
});
test.afterAll(async () => { await mcp.request.dispose(); });

test.describe('corpus · the publish switch is labelled as a publish switch', () => {
  test('the control that writes `published` names publishing, not the sitemap',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      await adminPage.getByRole('button', { name: /^edit:/i }).first().click();

      // The switch is now the "everyone" choice of the "who can read" radio group (the testid
      // carries the entry id, `wiki-<uuid>-seo-indexed`, so select by suffix).
      const box = adminPage.locator('[data-testid$="-seo-indexed"]').first();
      await expect(box).toBeVisible();
      // What names it: the <label> tied to the radio by `for`, under the group's <legend>.
      const own = await adminPage.locator(`label[for="${await box.getAttribute('id')}"]`).textContent();
      const group = await box.locator('xpath=ancestor::fieldset[1]/legend').textContent();
      const label = `${group ?? ''} ${own ?? ''}`.toLowerCase();

      expect(label, 'the switch must name what it actually decides: who can read, i.e. whether this is public')
        .toMatch(/who can read|everyone|publish|public/);
      // Mentioning only the sitemap passes off a consequence as the concept —
      // choosing it away takes down the whole public page.
      expect(
        label.includes('sitemap') && !/who can read|everyone|publish|public/.test(label),
        'the label may mention the sitemap, but not instead of who can read it',
      ).toBe(false);
    });
});

test.describe('corpus · the reach shown is the reach stored', () => {
  // W1 —— the pick on "write a note" is stored, not drawn.
  test('a new note keeps the reach picked on the form', async ({ adminPage: page }) => {
    await gotoAdminSection(page, 'wiki');
    const made = async (title: string, tier: string): Promise<void> => {
      await page.getByTestId('wiki-new-btn').click();
      await page.getByRole('radio', { name: tier, exact: true }).check();
      await page.getByTestId('wiki-create-title').fill(title);
      await page.getByTestId('wiki-create-body').fill(`${title} body`);
      await page.getByTestId('wiki-create-submit').click();
      await expect(page.getByTestId('wiki-saved-receipt')).toBeVisible();
    };
    await made('W1 note for everyone', 'everyone');
    await made('W1 note for codes', 'people with a code');
    await page.reload();
    await expect(noteRow(page, 'W1 note for everyone').locator('[data-testid^="wiki-reach-"]'), 'the row says everyone')
      .toContainText('everyone');
    const list = await (await page.request.get(`${BACKEND}/api/admin/corpus/wiki?limit=200`)).json() as
      { items: { id: string; title: string }[] };
    const published = async (t: string): Promise<boolean> => {
      const id = list.items.find((n) => n.title === t)?.id ?? '';
      return (await (await page.request.get(`${BACKEND}/api/admin/corpus/wiki/${id}`)).json() as { published: boolean }).published;
    };
    expect(await published('W1 note for everyone'), 'stored as published').toBe(true);
    expect(await published('W1 note for codes'), 'stored as not published').toBe(false);
  });

  // W6 —— the warning appears only when the note reaches further than its parent.
  test('"reaches further" shows only under a parent that is narrower', async ({ adminPage: page }) => {
    await openGrid(page);
    const warn = (title: string) => noteRow(page, title).getByText('reaches further than the note above it');
    await expect(noteRow(page, 'Child everyone under codes')).toBeVisible();
    await expect(warn('Child everyone under codes')).toBeVisible();
    await expect(noteRow(page, 'Child everyone under everyone')).toBeVisible();
    await expect(warn('Child everyone under everyone'), 'parent is also everyone: no warning').toHaveCount(0);
  });

  // H5 —— "only me" is not offered anywhere until the product can store it.
  test('no "who can read" control offers only me', async ({ adminPage: page }) => {
    const reach = (scope: Page | ReturnType<Page['getByTestId']>) => scope.getByRole('group', { name: 'who can read' });
    await openGrid(page);
    await expect(page.getByTestId('wiki-tier-filter')).not.toContainText(/only me/i);
    await page.getByTestId('wiki-new-btn').click();
    await expect(reach(page).getByRole('radio'), 'create: codes and everyone').toHaveCount(2);
    await expect(reach(page).getByRole('radio', { name: 'only me' })).toHaveCount(0);
    await noteRow(page, 'Parent everyone').first().getByRole('button', { name: /^edit/i }).click();
    const seo = page.getByTestId(`wiki-${ids['pAll']}-seo-form`);
    await expect(reach(seo).getByRole('radio', { name: 'everyone' })).toBeVisible();
    await expect(reach(seo).getByRole('radio'), 'note edit: codes and everyone').toHaveCount(2);
    await gotoAdminSection(page, 'output');
    await page.locator('[data-testid^="output-row-"]', { hasText: 'An output piece' })
      .getByRole('button', { name: /^edit/i }).click();
    const outSeo = page.getByTestId(`output-${ids['output']}-seo-form`);
    await expect(reach(outSeo).getByRole('radio', { name: 'everyone' })).toBeVisible();
    await expect(reach(outSeo).getByRole('radio'), 'output edit: codes and everyone').toHaveCount(2);
  });

  // H6 —— the note editor lists no invented codes and points at the real control.
  test('the note editor names no drawn codes and links to the codes page', async ({ adminPage: page }) => {
    await openGrid(page);
    await noteRow(page, 'Parent everyone').first().getByRole('button', { name: /^edit/i }).click();
    const seo = page.getByTestId(`wiki-${ids['pAll']}-seo-form`);
    await expect(seo).toBeVisible();
    await expect(seo).not.toContainText('NORA-001');
    await expect(seo).not.toContainText('INV-7QK2');
    await expect(seo.getByRole('link').first()).toHaveAttribute('href', /\/admin\/codes/);
    await seo.getByRole('link').first().click();
    await page.waitForURL('**/admin/codes');
  });

  // H7 —— no "last used by your AI" column.
  test('note rows carry no last-used column', async ({ adminPage: page }) => {
    await openGrid(page);
    await expect(noteRow(page, 'Parent everyone')).toBeVisible();
    const list = page.getByTestId('wiki-list');
    await expect(list).not.toContainText(/last used by your AI/i);
    await expect(list).not.toContainText(/today · 3 times|yesterday|last week|not used yet/i);
  });
});
