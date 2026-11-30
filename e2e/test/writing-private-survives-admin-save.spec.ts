// writing-private-survives-admin-save.spec.ts —— saving a private writing in the admin keeps it private.
//
// User story: the owner makes a writing private (through their AI client, or the vault). Later they
// open it in /admin/writings to fix a typo in the title and press save. A visitor with no code must
// still get the locked page. The admin form used to send `visibility: 'public'` on every save, so one
// save in the panel published a private essay.

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { gotoAdminSection, openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'private-survives@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'privsurvives',
  fullName: 'Private Survives',
};
const SLUG = 'kept-private';
const SECRET = 'The number nobody outside the room should read is forty-two thousand.';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('a private writing stays private after an admin save', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('edit the title in the admin and save → a codeless visitor still gets the locked page',
    async ({ adminPage, browser }) => {
      // Before the owner touches it: locked for a stranger.
      const before = await browser.newContext();
      const strangerBefore = await before.newPage();
      await openReader(strangerBefore, `/writings/${SLUG}`);
      await expect(strangerBefore.getByText(/for people with a code/i)).toBeVisible({ timeout: 10_000 });
      await before.close();

      await gotoAdminSection(adminPage, 'writings');
      await adminPage.getByTestId(`writing-edit-${SLUG}`).click();
      await expect(adminPage.getByTestId('writing-edit-modal')).toBeVisible();
      await adminPage.getByTestId('writing-field-title').fill('Kept private, typo fixed');
      await adminPage.getByTestId('writing-edit-submit').click();
      await expect(adminPage.getByTestId('writing-edit-modal')).toBeHidden({ timeout: 10_000 });

      const after = await browser.newContext();
      const stranger = await after.newPage();
      await openReader(stranger, `/writings/${SLUG}`);
      await expect(
        stranger.getByText(/for people with a code/i),
        'the save changed a title; it must not have changed who can read the essay',
      ).toBeVisible({ timeout: 10_000 });
      await expect(stranger.getByTestId('writing-article-body')).toHaveCount(0);
      await after.close();
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'private-survives');
  const sid = await initMCP(request, token);
  await callTool(request, token, sid, 'writing_create', {
    slug: SLUG, title: 'Kept private',
    excerpt: 'For people with a code.',
    body_md: SECRET, visibility: 'private', locked_body: 'This one is for invited readers.',
    cover_headline: 'private.', cover_hue: 'amber',
    tags: ['private'], publish: true,
  });
  await request.dispose();
}
