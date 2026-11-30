// admin-nav-group-opens-in-place.spec.ts —— opening a sidebar group shows its sections; choosing one
// is the only navigation, and the page that opens is the one the sidebar marks.
//
// Defect (found by the full suite, 2026-11-25): a group head led to the group's first section, so
// "settings → account" was two navigations in a row. When the first one finished last, the owner sat
// on "the AI" while the sidebar lit "account" (or the address itself went back to "the AI"). Three
// unrelated specs went red on it: account-email-change, admin-data-store-policy, admin-roles #103.

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'group-in-place@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'groupinplace',
  fullName: 'Group In Place',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

// headMark —— the group head's accent mark (an inset box-shadow), as the browser paints it.
function headMark(page: Page, group: string): Promise<string> {
  return page.getByTestId(`admin-nav-group-${group}`).locator('..')
    .evaluate((el) => getComputedStyle(el).boxShadow);
}

test.describe('admin sidebar · a group opens in place', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('opening "settings" keeps the page; choosing "account" opens account and marks it',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      await expect(adminPage.getByTestId('today-verdict')).toBeVisible({ timeout: 10_000 });

      await adminPage.getByTestId('admin-nav-group-settings').click();
      await expect(adminPage.getByTestId('admin-nav-account'), 'the group lists its sections').toBeVisible();
      await expect(adminPage, 'opening a group is not a navigation').toHaveURL(/\/admin\/dashboard$/);
      await expect(adminPage.getByTestId('today-verdict'), 'the page the owner was on stays').toBeVisible();
      // The accent mark follows the click: the opened group carries it, the page's own group lets go.
      await expect.poll(() => headMark(adminPage, 'settings'), 'the opened group is marked').not.toBe('none');
      await expect.poll(() => headMark(adminPage, 'today'), 'the old group is not').toBe('none');

      await adminPage.getByTestId('admin-nav-account').click();
      await expect(adminPage).toHaveURL(/\/admin\/account$/);
      await expect(adminPage.getByTestId('section-title'), 'the page that opens is the one chosen').toHaveText('account');
      await expect(
        adminPage.locator('#admin-sidebar [aria-current="page"]'),
        'the sidebar marks the page that is open',
      ).toHaveText('account');
    });

  test('a group opened and left without choosing closes again on the next page',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      await adminPage.getByTestId('admin-nav-group-jobs').click();
      await expect(adminPage.getByTestId('admin-nav-sources')).toBeVisible();
      // Leave by another way than a jobs section: "today" is a page of its own.
      await adminPage.getByTestId('admin-nav-group-today').click();
      await expect(adminPage).toHaveURL(/\/admin\/dashboard$/);
      // A group head is a button that is `aria-current="true"` while its group is the chosen one
      // (it carries no aria-expanded); closed again = no longer chosen.
      await expect(adminPage.getByTestId('admin-nav-group-jobs').locator('..'), 'jobs closed again')
        .not.toHaveAttribute('aria-current', 'true');
      await expect(adminPage.getByTestId('admin-nav-sources'), 'and its sections are not listed')
        .toHaveCount(0);
      await adminPage.getByTestId('admin-nav-group-corpus').click();
      await expect(adminPage.getByTestId('admin-nav-wiki'), 'a group still opens after that').toBeVisible();
    });

  test('coming back to a page does not bring back a group opened there earlier',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      // Open "what I wrote" on today, take the inbox, then come back to today.
      await adminPage.getByTestId('admin-nav-group-corpus').click();
      await adminPage.getByTestId('admin-nav-raw').click();
      await expect(adminPage).toHaveURL(/\/admin\/raw$/);
      await adminPage.getByTestId('admin-nav-group-today').click();
      await expect(adminPage).toHaveURL(/\/admin\/dashboard$/);
      await expect(adminPage.getByTestId('admin-nav-group-corpus').locator('..'), 'the old choice stays closed')
        .not.toHaveAttribute('aria-current', 'true');
      await expect(adminPage.getByTestId('admin-nav-raw'), 'and its sections are not listed')
        .toHaveCount(0);
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await request.dispose();
}
