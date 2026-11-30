// output-landing-extended.spec.ts —— output landing extended: 404, AskAboutThis.
//
// User story:
//   1. a non-existent output slug → 404
//   2. AskAboutThis (kind=output) → /?q=...

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'out-ext@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'outext',
  fullName: 'Output Ext Owner',
};

test.describe('output landing extended cases', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('nonexistent output slug → locked view',
    async ({ page }) => {
      await openReader(page, '/output/nonexistent-output-slug-xyz');
      await expect(page.getByRole('heading', { name: 'This piece is for people with a code' }))
        .toBeVisible({ timeout: 5_000 });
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
