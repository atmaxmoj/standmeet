// admin-nav-i18n.spec.ts — the admin sidebar nav (section labels + group headers) and the section
// heading must follow the UI locale, not stay English. Before this, lib/admin/nav.ts hardcoded
// English labels and the sidebar rendered them straight; no test exercised a non-English locale's
// nav, so the gap shipped unnoticed.
//
// The sidebar lists a group's sections only while that group is open, so each label is read on a
// page inside its own group: the inbox and outputs on /admin/raw, the AI on /admin/providers, the
// pages on /admin/microsites. Group heads are on every page.
//
// Guard: black-box — owner signs in via the UI, opens a section in English then in Chinese, reads
// the rendered nav + heading. A positive check on both locales (English nav reads English, Chinese
// nav reads Chinese) so a no-op that leaves every label English fails.

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'navi18n@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'navi18n',
  fullName: 'Nav i18n Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin nav + section heading are translated', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    await request.dispose();
  });

  test('English by default; Chinese under /zh — sidebar labels, group headers, and the heading',
    async ({ adminPage: page }) => {
      // default locale (en): the nav reads English.
      await openReader(page, '/admin/raw');
      await expect(page.getByTestId('admin-nav-raw'), 'en nav label').toHaveText('inbox');
      await expect(page.getByTestId('admin-nav-output'), 'en: output slug shows "outputs"').toHaveText('outputs');
      await expect(page.getByTestId('admin-nav-group-corpus'), 'en group head').toHaveText('what I wrote');
      await expect(page.getByTestId('admin-nav-group-doors'), 'en group head').toHaveText('who gets in');
      // The big heading behind the door reads the same name as the sign on it.
      await expect(page.getByTestId('section-header'), 'en heading').toContainText('inbox');
      await openReader(page, '/admin/providers');
      await expect(page.getByTestId('admin-nav-providers'), 'en: the providers section is "the AI"').toHaveText('the AI');

      // Chinese (/zh prefix): the nav + group headers + heading read Chinese.
      await openReader(page, '/zh/admin/raw');
      await expect(page.getByTestId('admin-nav-raw'), 'zh nav label').toHaveText('收件箱');
      await expect(page.getByTestId('admin-nav-output'), 'zh: output section name').toHaveText('输出');
      // a group header is translated too
      await expect(page.getByTestId('admin-nav-group-corpus'), 'zh group header').toHaveText('我写的');
      await expect(page.getByTestId('admin-nav-group-doors'), 'zh group header').toHaveText('谁进得来');
      // the section heading (SectionHeader) reads the same translated name
      await expect(page.getByTestId('section-header'), 'zh heading').toContainText('收件箱');
      await openReader(page, '/zh/admin/microsites');
      await expect(page.getByTestId('admin-nav-microsites')).toHaveText('页面');
      await openReader(page, '/zh/admin/providers');
      await expect(page.getByTestId('admin-nav-providers'), 'zh: the providers section name').toHaveText('分身用的 AI');

      // The landing page's body is translated too, not only the chrome: its own heading line reads
      // Chinese under /zh.
      await openReader(page, '/zh/admin/dashboard');
      await expect(page.getByTestId('dashboard'), 'zh: the today page speaks Chinese').toContainText('今天');
      await expect(page.getByTestId('today-verdict'), 'zh: the verdict sentence is Chinese').toHaveText(/[一-鿿]/);
    });
});
