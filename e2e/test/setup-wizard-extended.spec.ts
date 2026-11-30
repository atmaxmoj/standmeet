// setup-wizard-extended.spec.ts —— setup wizard extended: handle validation,
// publicUrl validation, provider step, back button.
//
// User story:
//   1. step 1 → handle with illegal characters → next disabled
//   2. step 1 → publicUrl not http → next disabled
//   3. step 3 → select provider → key field placeholder changes
//   4. step 3 → ollama selected → key field hidden (needsKey=false)
//   5. back button → return to previous step → data preserved
//   6. step 1 empty → next disabled (realtime)

import type { Page } from '@playwright/test';

import { resetInstance } from '@/fixtures/instance';
import { test, expect } from '@/fixtures/test';
import { APP_BASE } from '@/fixtures/stack';

const OWNER = {
  full: 'Test User',
  handle: 'testuser',
  publicUrl: APP_BASE,
  email: 'test@example.com',
  password: 'correct-horse-battery-staple',
};

test.describe('setup wizard extended validation', () => {
  test.beforeEach(() => { resetInstance(); });

  test('handle with illegal chars → next advances (server validates)',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await page.getByTestId('full').fill(OWNER.full);
      await openHandle(page);
      await page.getByTestId('handle').fill('bad handle!@#');
      // Client side does not validate handle chars — next advances to step 2
      await expect(page.getByTestId('next')).toBeEnabled();
      await page.getByTestId('next').click();
      // Should be on step 2 now (email field visible)
      await expect(page.getByTestId('email')).toBeVisible({ timeout: 3_000 });
    });

  // The address is no longer a field: it is the one the page was opened on, shown as fixed text.
  // A value without http cannot be typed any more; what can be checked is that the shown address
  // is a full http(s) address and is the one claimed with.
  test('the page address is shown as the opened origin (http), not asked',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await expect(page.getByTestId('public-url-shown')).toHaveText(/^https?:\/\/\S+$/);
    });

  test('step 3 → provider select changes key placeholder',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await fillStep1(page);
      await page.getByTestId('next').click();
      await fillStep2(page);
      await page.getByTestId('next').click();
      // Step 3: AI provider
      const keyField = page.getByTestId('setup-ai-key');
      await expect(keyField).toBeVisible({ timeout: 5_000 });
      // Select anthropic (chip button)
      await page.getByTestId('setup-provider-anthropic').click();
      const anthropicPlaceholder = await keyField.getAttribute('placeholder');
      // Select openai (chip button)
      await page.getByTestId('setup-provider-openai').click();
      const openaiPlaceholder = await keyField.getAttribute('placeholder');
      expect(anthropicPlaceholder).not.toBe(openaiPlaceholder);
    });

  test('step 3 → custom (self-hosted) → key field disabled',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await fillStep1(page);
      await page.getByTestId('next').click();
      await fillStep2(page);
      await page.getByTestId('next').click();
      // ollama is now folded into the "custom · self-hosted" preset (needsKey=false); it sits
      // behind "something else".
      await page.getByText(/^something else/).click();
      await page.getByTestId('setup-provider-custom').click();
      // Key field should be disabled for self-hosted (needsKey=false)
      await expect(page.getByTestId('setup-ai-key')).toBeDisabled();
    });

  test('back button → returns to previous step with data preserved',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await fillStep1(page);
      await page.getByTestId('next').click();
      // On step 2 now
      await page.getByTestId('email').fill(OWNER.email);
      // Go back
      await page.getByRole('button', { name: /back/i }).click();
      // Step 1 data should be preserved
      await expect(page.getByTestId('full')).toHaveValue(OWNER.full);
      await expect(page.getByTestId('handle')).toHaveValue(OWNER.handle);
      await expect(page.getByTestId('public-url-shown')).toHaveText(/^https?:\/\//);
    });

  // The next button is never disabled: an empty press flags the name and stays on step 1.
  test('step 1 all empty → next flags the name and stays',
    async ({ page }) => {
      await page.waitForURL(/\/setup\?t=/, { timeout: 10_000 });
      await page.getByTestId('next').click();
      await expect(page.getByTestId('error')).toContainText(/name first/i);
      await expect(page.getByTestId('full')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByTestId('email')).toBeHidden();
    });
});

// openHandle —— the short name sits behind a disclosure; it is made from the name until typed in.
async function openHandle(page: Page): Promise<void> {
  await page.getByText(/^a short name for your page/).click();
}

async function fillStep1(page: Page): Promise<void> {
  await page.getByTestId('full').fill(OWNER.full);
  await openHandle(page);
  await page.getByTestId('handle').fill(OWNER.handle);
}

async function fillStep2(page: Page): Promise<void> {
  await page.getByTestId('email').fill(OWNER.email);
  await page.getByTestId('password').fill(OWNER.password);
  await page.getByTestId('password-confirm').fill(OWNER.password);
}
