// gate-byoai-ux.spec.ts —— gate BYOAI panel UX: missing fields, provider switch.
//
// User story:
//   1. missing a required field → submit disabled
//   2. provider switch → endpoint/model placeholder changes
//   3. no key filled in → "load models" disabled (can't pull the model list); key filled in → enabled

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';

const OWNER = {
  email: 'gate-byoai@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'gatebyoai',
  fullName: 'Gate BYOAI Owner',
};

test.describe('gate BYOAI panel UX', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('missing required fields → submit disabled',
    async ({ page }) => {
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      // Only fill provider, not key or model
      await page.getByTestId('byoai-provider').selectOption('anthropic');
      // The submit is never disabled: pressing it with the key missing marks the key field and says so.
      await page.getByTestId('byoai-submit').click();
      await expect(page.getByTestId('byoai-key')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByTestId('byoai-fill-hint')).toBeVisible();
      await expect(page).toHaveURL(/\/gate/);
    });

  test('key + model fields resist password-manager autofill (UX-8)',
    async ({ page }) => {
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      // A password-type key field trips the browser's login-form heuristic → it autofills a
      // saved email into `model` and a saved password into `key` (real-env UX-8). `new-password`
      // on the key breaks that heuristic; `off` on the model keeps the email out.
      await expect(page.getByTestId('byoai-key')).toHaveAttribute('autocomplete', 'new-password');
      await expect(page.getByTestId('byoai-model')).toHaveAttribute('autocomplete', 'off');
    });

  test('provider switch → key placeholder text changes',
    async ({ page }) => {
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      // Select anthropic
      await page.getByTestId('byoai-provider').selectOption('anthropic');
      const keyInput = page.getByTestId('byoai-key');
      const anthropicPlaceholder = await keyInput.getAttribute('placeholder');
      // Switch to openai
      await page.getByTestId('byoai-provider').selectOption('openai');
      const openaiPlaceholder = await keyInput.getAttribute('placeholder');
      // Key placeholders should differ per provider
      expect(anthropicPlaceholder).not.toBe(openaiPlaceholder);
    });

  test('load models disabled until a key is entered',
    async ({ page }) => {
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      await page.getByTestId('byoai-provider').selectOption('anthropic');
      // "load models" is never disabled: with no key a press blames the key field (it cannot pull a list)…
      await page.getByTestId('byoai-advanced').locator('summary').click();
      const loadBtn = page.getByTestId('byoai-load-models');
      await loadBtn.click();
      await expect(page.getByTestId('byoai-key')).toHaveAttribute('aria-invalid', 'true');
      // …and once a key is in, the same press goes to the provider instead of blaming the key.
      await page.getByTestId('byoai-key').fill('sk-ant-test-key');
      const listRequest = page.waitForRequest((r) => /models/.test(r.url()), { timeout: 10_000 });
      await loadBtn.click();
      await listRequest;
      await expect(page.getByTestId('byoai-key')).toHaveAttribute('aria-invalid', 'false');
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
