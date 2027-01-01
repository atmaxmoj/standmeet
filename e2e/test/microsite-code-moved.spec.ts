// microsite-code-moved.spec.ts — a page does not become public when its code is moved away.
//
// Live instance, 2026-12-31: a cover page had one code. The code was bound to another page
// (codes.set_microsite). The first page then had no code row pointing at it, the rule "open iff no
// code was ever bound" read that as "never bound", and the page was served to anyone for some
// minutes. The revoke path was closed the day before (microsite-code-gone.spec.ts); this is the
// same page state reached by moving or clearing the binding.
//
// Rule: a page that once had a code opens to everyone only when the owner says so.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Browser } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { publishPage, setPageOpenWithoutCode } from '@/fixtures/microsite-rig';

const OWNER = {
  email: 'code-moved@example.com', password: 'correct-horse-battery-staple',
  handle: 'codemoved', fullName: 'Code Moved Owner',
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

const bind = (codeID: string, slug: string) =>
  callTool(admin, token, sid, 'codes.set_microsite', { code_id: codeID, slug, on_code_gone: 'keep' });

// served —— what a person with no session gets at /p/<slug>: the letter, or not.
async function served(browser: Browser, slug: string): Promise<boolean> {
  const stranger = await browser.newContext();
  const body = await (await stranger.request.get(`/p/${slug}`)).text();
  await stranger.close();
  return body.includes(MARK);
}

test.describe('microsites · the page when its code is moved away', () => {
  test.describe.configure({ mode: 'serial', timeout: 600_000 });

  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    admin = await playwright.request.newContext();
    await claim(admin, findSetupToken(), OWNER);
    csrf = (await loginAPI(admin, OWNER.email, OWNER.password)).csrf;
    token = await createAPIToken(admin, csrf, 'code-moved');
    sid = await initMCP(admin, token);
    for (const slug of ['first', 'second', 'cleared', 'never']) {
      await publishPage(admin, csrf, slug, APP, 400_000);
    }
  });

  test.afterAll(async () => { await admin.dispose(); });

  test('the code is bound to another page: the first page stays closed', async ({ browser }) => {
    const code = await createCode(admin, csrf, { code: 'MOVE-001', label: 'moved' });
    await bind(code.id, 'first');
    expect(await served(browser, 'first'), 'closed while its code is bound').toBe(false);

    await bind(code.id, 'second');
    expect(await served(browser, 'first'), 'the page its code left is not served').toBe(false);
    expect(await served(browser, 'second'), 'the page the code went to is closed too').toBe(false);
  });

  test('the binding is cleared: the page stays closed', async ({ browser }) => {
    const code = await createCode(admin, csrf, { code: 'CLEAR-001', label: 'cleared' });
    await bind(code.id, 'cleared');
    await bind(code.id, '');
    expect(await served(browser, 'cleared'), 'a page with its binding cleared is not served').toBe(false);
  });

  test('the owner opens a page that lost its code, and it is served', async ({ browser }) => {
    await setPageOpenWithoutCode(admin, csrf, 'first', true);
    expect(await served(browser, 'first'), 'the owner said open').toBe(true);
  });

  test('a page that never had a code stays open', async ({ browser }) => {
    expect(await served(browser, 'never'), 'no code was ever bound').toBe(true);
  });
});
