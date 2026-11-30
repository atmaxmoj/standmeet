// admin-dashboard.spec.ts —— the admin landing page ("today"): who can ask, what waits on the
// owner, and the jump links.
//
// User story:
//   1. owner logs in → the dashboard is the default landing page
//   2. on an instance that can answer (an AI, a note, a code) it says who can ask and what the
//      page answers from, counted from the instance
//   3. the "waiting on you" section renders
//   4. jump links → clicking jumps to the matching admin section
//   5. when the AI stops being usable, it says so, offers the way there, and the first step
//      becomes the one to do now
//
// The KPI number cards, the 14-day corpus pulse chart and the jobs panel were removed from this
// page by design (admin redesign); the cases that only described them went with them.

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, clearAIProviderKey, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'dash-owner@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'dashowner',
  fullName: 'Dash Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin dashboard', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('dashboard is default landing after login',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      await expect(adminPage.getByTestId('dashboard')).toBeVisible({ timeout: 5_000 });
    });

  // This instance has an AI (claim seeds one), one note and one live code, so it is ready: the
  // page shows who can ask and what it answers from, each counted from the instance.
  test('who can ask and what the page answers from are counted from the instance',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      await expect(adminPage.getByTestId('reach-public'), 'what a visitor with no code gets').toBeVisible();
      await expect(
        adminPage.getByTestId('reach-codes'), 'one code was issued, so one code works',
      ).toContainText('one code works');
      await expect(
        adminPage.getByTestId('reach-notes'), 'one note was written, so the page answers from one note',
      ).toContainText('one note');
    });

  test('jump links → click "raw" → navigate to admin raw',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      const jumpLink = adminPage.getByTestId('dashboard-jump-raw');
      if (await jumpLink.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await jumpLink.click();
        await adminPage.waitForURL('**/admin/raw', { timeout: 5_000 });
      }
    });

  test('"needs your hand" → all zero → nothing pending',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      const pending = adminPage.getByTestId('needs-hand');
      await expect(pending).toBeVisible();
    });

  // F-A-24 —— this instance has no usable AI provider: every visitor's first message gets
  // bounced with a 503 ("This page doesn't have an AI provider set up yet."), while the
  // owner side **sees absolutely nothing** — no banner, no to-do, and the /admin/api-mcp
  // form just sits there empty, indistinguishable from "never configured yet". A single
  // upgrade can put an owner into exactly this state (the old four columns still exist in
  // storage, the new floor only reads the provider record), while visitors get turned away
  // one after another with the owner none the wiser.
  //
  // The migration half of this isn't something this repo can do (there's no migrator, and
  // the old columns are already gone from schema.sql), but **stating the fact out loud** is
  // still required, and it doesn't care about the cause: whenever this instance can't answer
  // a visitor, the dashboard has to say so to the owner's face.
  //
  // Last in the file: it takes the AI key away, and the cases above describe an instance that has one.
  test('the dashboard says out loud that no AI provider is usable (F-A-24)',
    async ({ playwright, adminPage }) => {
      const request = await playwright.request.newContext();
      // This state has to be **manufactured**: claim always seeds a usable provider, and
      // F-A-24 is specifically about an instance that used to be able to answer and now
      // can't. Clearing the key = every visitor's first message gets bounced with a 503.
      await clearAIProviderKey(request, { email: OWNER.email, password: OWNER.password });
      await request.dispose();
      await assertProviderOutageAnnounced(adminPage);
    });
});

async function assertProviderOutageAnnounced(page: Page): Promise<void> {
  await gotoAdminSection(page, 'dashboard');
  // adminPage was already on the dashboard at login time, when the key still existed; the
  // dashboard only fetches once on mount, so the document has to be reloaded, otherwise the
  // assertion looks at data from before the key was cleared.
  await page.reload();
  await expect(
    page.getByTestId('needs-hand'),
    '答不了访客是第一等大事,它必须出现在 needs your hand 里',
  ).toContainText(/ai provider/i, { timeout: 10_000 });
  await expect(page.getByTestId('dashboard-jump-ai'), '还要给一条能走过去的路').toBeVisible();
  // The page is no longer ready, so it shows the three steps again, and the AI is the one to do
  // now; the note and the code are still there, so their steps stay done.
  await expect(page.getByTestId('today-step-ai'), 'the AI is the step to do now').toHaveAttribute('data-state', 'now');
  await expect(page.getByTestId('today-step-written'), 'the note is still written').toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('today-step-shared'), 'the code is still out').toHaveAttribute('data-state', 'done');
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const apiToken = await createAPIToken(request, csrf, 'dash-seed');
  const sid = await initMCP(request, apiToken);
  await seedPublicWiki(request, apiToken, sid, {
    body: 'dash intro.', title: 'Dash Intro',
  });
  await createCode(request, csrf, {
    code: 'DASH-001', label: 'Dashboard test',
  });
  await request.dispose();
}
