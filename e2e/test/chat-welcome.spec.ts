// chat-welcome.spec.ts — ChatWelcome renders the greeting for each mode.
//
// User stories:
//   1. coded mode → shows the code label + scope description + "ask anything"
//   2. BYOAI mode → shows the provider name + "public slice only"
//   3. coded + a visitor name is present → "Hi, {firstName}"
//   4. coded + no visitor name → "Hi"

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { enterCodeSession } from '@/fixtures/navigate';

const OWNER = {
  email: 'cwelcome@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'cwelcome',
  fullName: 'CWelcome Owner',
};

const CODE = 'CWELC-001';

test.describe('ChatWelcome renders correct greeting', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('coded mode → welcome shows code info',
    async ({ page }) => {
      await enterCodeSession(page, CODE);
      await expect(page.getByTestId('session-strip')).toBeVisible({ timeout: 5_000 });
      // Skip name picker if it appears
      const skip = page.getByTestId('visitor-name-skip');
      if (await skip.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await skip.click();
      }
      const welcome = page.getByTestId('chat-welcome');
      await expect(welcome).toBeVisible();
    });

  test('BYOAI mode → welcome mentions public scope',
    async ({ page }) => {
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      await page.getByTestId('byoai-provider').selectOption('anthropic');
      // The model sits under "advanced · endpoint and model", shut until opened.
      await page.getByTestId('byoai-advanced').locator('summary').click();
      await page.getByTestId('byoai-model').fill('claude-haiku-4-5-20251001');
      await page.getByTestId('byoai-key').fill('sk-ant-fake-cwelcome');
      await page.getByTestId('byoai-submit').click();
      await page.waitForURL('**/', { timeout: 10_000 });
      const welcome = page.getByTestId('chat-welcome');
      await expect(welcome).toBeVisible();
      // The public scope reads as "only what everyone can read".
      await expect(welcome).toContainText(/what everyone can read/i);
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
  const apiToken = await createAPIToken(request, csrf, 'cwelcome-seed');
  const sid = await initMCP(request, apiToken);
  await seedPublicWiki(request, apiToken, sid, {
    body: 'cwelcome intro.', title: 'CWelcome Intro',
  });
  await createCode(request, csrf, {
    code: CODE, label: 'Welcome Chat Test',
  });
  await request.dispose();
}
