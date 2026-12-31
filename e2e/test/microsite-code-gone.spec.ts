// microsite-code-gone.spec.ts — a page does not become public when its code goes.
//
// Owner report (2026-12-30): withdrawing an application revokes its code. The cover page bound to
// that code then had no active code, and the rule "open iff no active code is bound" turned it
// public: twelve cover letters of withdrawn applications were served to anyone, listed on the gate,
// and fetched by crawlers.
//
// Owner decision: a page that lost its code never becomes public. The binding carries a choice of
// what happens to the page when its last code goes: by default the page goes to the trash with it;
// "keep" leaves the page in place, closed. A page the owner opened to everyone is not touched.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode, revokeCode } from '@/fixtures/codes';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { bindCodeToPage, publishPage, setPageOpenWithoutCode } from '@/fixtures/microsite-rig';
import { enterCodeSession, openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'code-gone@example.com', password: 'correct-horse-battery-staple',
  handle: 'codegone', fullName: 'Code Gone Owner',
};
const MARK = 'A letter for one reader';
const APP = `export default function App() {
  return <main data-testid="microsite"><h1>${MARK}</h1></main>;
}`;

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

let admin: APIRequestContext;
let csrf = '';
let token = '';
let sid = '';

const tool = <T>(name: string, args: Record<string, unknown>) => callTool<T>(admin, token, sid, name, args);
const trashed = async () =>
  (await tool<{ items: { slug: string }[] }>('microsite.trash', {})).items.map((p) => p.slug);

test.describe('microsites · the page when its code goes', () => {
  test.describe.configure({ mode: 'serial', timeout: 600_000 });

  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    admin = await playwright.request.newContext();
    await claim(admin, findSetupToken(), OWNER);
    csrf = (await loginAPI(admin, OWNER.email, OWNER.password)).csrf;
    token = await createAPIToken(admin, csrf, 'code-gone');
    sid = await initMCP(admin, token);
  });

  test.afterAll(async () => { await admin.dispose(); });

  test('bound with "keep": the page stays, closed, after its code is revoked', async ({ browser }) => {
    await publishPage(admin, csrf, 'kept', APP, 400_000);
    const code = await createCode(admin, csrf, { code: 'KEPT-001', label: 'kept' });
    await tool('codes.set_microsite', { code_id: code.id, slug: 'kept', on_code_gone: 'keep' });
    await revokeCode(admin, csrf, code.id);

    const visitor = await browser.newContext();
    const page = await visitor.newPage();
    await openReader(page, '/p/kept');
    await page.waitForURL('**/gate**', { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: MARK }), 'the letter is not shown').toHaveCount(0);
    await visitor.close();
    expect(await trashed(), 'a kept page is not in the trash').not.toContain('kept');
  });

  test('by default the page goes to the trash with its last code', async ({ browser }) => {
    await publishPage(admin, csrf, 'goes', APP, 400_000);
    const first = await createCode(admin, csrf, { code: 'GOES-001', label: 'first' });
    const second = await createCode(admin, csrf, { code: 'GOES-002', label: 'second' });
    await bindCodeToPage(admin, csrf, first.id, 'goes');
    await bindCodeToPage(admin, csrf, second.id, 'goes');

    await revokeCode(admin, csrf, first.id);
    const holder = await browser.newContext();
    const page = await holder.newPage();
    await enterCodeSession(page, 'GOES-002', 'Recruiter');
    await page.waitForURL('**/p/goes**', { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: MARK }), 'the other code still opens the page')
      .toBeVisible({ timeout: 15_000 });
    await holder.close();
    expect(await trashed(), 'a page with a code left stays').not.toContain('goes');

    await revokeCode(admin, csrf, second.id);
    await expect.poll(trashed, { timeout: 30_000, message: 'the page follows its last code' })
      .toContain('goes');
    const stranger = await browser.newContext();
    expect((await stranger.request.get('/p/goes')).status(), 'no code → not served').toBe(404);
    await stranger.close();
  });

  test('a page the owner opened to everyone stays open when a code bound to it is revoked',
    async ({ browser }) => {
      await publishPage(admin, csrf, 'public', APP, 400_000);
      const stranger = await browser.newContext();
      expect(await (await stranger.request.get('/p/public')).text(), 'a page with no code is open')
        .toContain(MARK);

      const code = await createCode(admin, csrf, { code: 'PUB-001', label: 'public' });
      await bindCodeToPage(admin, csrf, code.id, 'public');
      await setPageOpenWithoutCode(admin, csrf, 'public', true);
      await revokeCode(admin, csrf, code.id);
      // The reaction to the revoke is a job; give it the same time the default case needs.
      await expect.poll(trashed, { timeout: 30_000 }).toContain('goes');
      expect(await trashed(), 'an open page is not trashed').not.toContain('public');
      expect(await (await stranger.request.get('/p/public')).text(), 'still served to anyone')
        .toContain(MARK);
      await stranger.close();
    });
});
