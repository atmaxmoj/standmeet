// gate-request-access.spec.ts —— gate request access form: validation + submit.
//
// User story:
//   1. Empty email -> submission is blocked
//   2. Duplicate submission -> disabled to prevent resending
//   3. After submitting -> "sent, we'll get back to you" state

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { configureMailSupplier } from '@/fixtures/mail';
import { resetInstance, findSetupToken } from '@/fixtures/instance';

const OWNER = {
  email: 'gate-req@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'gatereq',
  fullName: 'Gate Request Owner',
};

test.describe('gate request access form', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('empty email → submit is flagged on the email field, nothing is sent',
    async ({ page }) => {
      await page.getByRole('link', { name: /ask for one/i }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      // Open the request form (collapsed by default)
      await page.getByRole('button', { name: /ask for a code/i }).click();
      // Fill name but not email
      await page.getByTestId('request-name').fill('Test User');
      await page.getByTestId('request-message').fill('I need access to your corpus for research.');
      // Submit is never disabled: an empty press flags the field instead.
      const sent: string[] = [];
      page.on('request', (r) => { r.method() === 'POST' && r.url().includes('/api/v1/access-requests') && sent.push(r.url()); });
      await page.getByTestId('request-submit').click();
      await expect(page.getByTestId('request-email')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByTestId('request-sent')).toHaveCount(0);
      expect(sent, 'a form with no email must not be sent').toHaveLength(0);
    });

  test('valid form submit → sent confirmation shown',
    async ({ page }) => {
      await page.getByRole('link', { name: /ask for one/i }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      await page.getByRole('button', { name: /ask for a code/i }).click();
      await page.getByTestId('request-email').fill('visitor@example.com');
      await page.getByTestId('request-name').fill('Test Visitor');
      await page.getByTestId('request-message').fill('I would like access please for research.');
      await page.getByTestId('request-submit').click();
      // Confirmation message
      await expect(page.getByTestId('request-sent')).toBeVisible({ timeout: 5_000 });
    });

  test('double submit → the second press sends nothing more',
    async ({ page }) => {
      await page.getByRole('link', { name: /ask for one/i }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      await page.getByRole('button', { name: /ask for a code/i }).click();
      await page.getByTestId('request-email').fill('double@example.com');
      await page.getByTestId('request-name').fill('Double Submitter');
      await page.getByTestId('request-message').fill('Please give me access, I am interested.');
      // Submit is never disabled; a repeat press while sending is ignored (and the form is
      // replaced by the confirmation). Count the requests that actually leave the browser.
      const sent: string[] = [];
      page.on('request', (r) => { r.method() === 'POST' && r.url().includes('/api/v1/access-requests') && sent.push(r.url()); });
      await page.getByTestId('request-submit').dblclick();
      await expect(page.getByTestId('request-sent')).toBeVisible({ timeout: 5_000 });
      expect(sent, 'two presses must send one request').toHaveLength(1);
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  // gate's request-access block only renders when the owner has a verified
  // mail supplier (can actually email back a code) — set one up via Mailpit.
  await configureMailSupplier(request, OWNER.email, OWNER.password);
  await request.dispose();
}
