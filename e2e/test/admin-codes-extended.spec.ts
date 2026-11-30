// admin-codes-extended.spec.ts —— codes extended: 3-col card, QR modal,
// quota bar, revoke visual, edit code, view conversations link.
//
// User stories:
//   1. 3-col card layout → members + scope chips + QR visible
//   2. QR click → QR modal / download
//   3. quota bar → visual progress bar
//   4. revoke → card leaves the default (active) list; under the revoked filter it reads revoked
//   5. edit code → change label / quota → save → card updates
//   6. "view conversations →" → jumps to conversations?code=XXX

import { test, expect } from '@/fixtures/test';
import type { Locator, Page, Playwright } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'codes-ext@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'codesext',
  fullName: 'Codes Ext Owner',
};

const CODE = 'CODESEXT-001';
const DUP_CODE = 'CODESEXT-DUP';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin codes extended features', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('create code → card visible with label + QR', async ({ adminPage }) => {
      await openCodes(adminPage);
      await adminPage.getByRole('button', { name: /new code/i }).click();
      await adminPage.getByTestId('code-input').fill(CODE);
      await adminPage.getByTestId('code-label').fill('Ext Test Code');
      await adminPage.getByTestId('code-max-members').fill('3');
      // Questions per person sits under the form's "limits" disclosure.
      await adminPage.getByTestId('code-form').getByText(/^limits/i).click();
      await adminPage.getByTestId('code-max-turns').fill('15');
      await adminPage.getByTestId('code-create').click();
      // The code lands as a row; its toggle opens the full card.
      const card = await openCard(adminPage, CODE);
      await expect(card).toBeVisible({ timeout: 5_000 });
      // QR should be visible on card
      await expect(card.locator('[data-testid="code-qr"]')).toBeVisible();
      // #30: a real QR — a dense module grid (qrcode-generator), not a sparse fake pattern.
      expect(await card.locator('[data-testid="code-qr"] svg rect').count())
        .toBeGreaterThan(100);
      // #31: the members block renders only once (previously body + footer each rendered it →
      // two toggles).
      await expect(card.getByTestId(`members-toggle-${CODE}`)).toHaveCount(1);
      // #32: expiry is shown explicitly (this code has no expires_at set → "no end date").
      const expiry = card.getByTestId('code-expiry');
      await expect(expiry).toBeVisible();
      await expect(expiry).toContainText(/no end date/i);
    });

  // Failure-surfacing guard: `access_codes.code` is `citext UNIQUE` (schema.sql
  // :193). Creating a second code with the same `code` value violates the
  // constraint, CodeRepo.Create returns an error, and the handler maps it to a
  // 5xx (codes.go runCreateCode → serverErr). The admin API layer throws on any
  // non-2xx and CodesSection's onCreate catch → report(e) → error toast, while
  // onClose only runs on the success path so the modal (code-form) stays open.
  test('duplicate code value → error toast + create modal stays open', async ({ adminPage }) => {
      await openCodes(adminPage);
      await createCode(adminPage, DUP_CODE, 'First Dup Code');
      await expect(adminPage.getByTestId(`code-row-${DUP_CODE}`))
        .toBeVisible({ timeout: 5_000 });

      // Same `code` value again → the refusal is said right under the code field (not a toast).
      await createCode(adminPage, DUP_CODE, 'Second Dup Code');
      const form = adminPage.getByTestId('code-form');
      await expect(form.getByText(/already used/i)).toBeVisible();
      await expect(form.getByTestId('code-input')).toHaveAttribute('aria-invalid', 'true');
      await expect(
        form,
        'create modal stays open on failure (not closed as if it saved)',
      ).toBeVisible();
      await adminPage.keyboard.press('Escape'); // tidy up so siblings start clean
    });

  test('edit code → change quotas → card updates', async ({ adminPage }) => {
      await openCodes(adminPage);
      const card = await openCard(adminPage, CODE);
      await card.getByRole('button', { name: 'edit', exact: true }).click();
      // Edit mode only shows quota fields (label/code not editable)
      await adminPage.getByTestId('code-max-members').fill('10');
      await adminPage.getByTestId('code-max-turns').fill('25');
      await adminPage.getByTestId('code-save').click();
      await expect(card).toContainText('/ 10 people', { timeout: 5_000 });
      await expect(card).toContainText('25 questions each');
    });

  test('view conversations link → navigates with code filter', async ({ adminPage }) => {
      await openCodes(adminPage);
      const card = await openCard(adminPage, CODE);
      const link = card.getByRole('link', { name: /view conversations/i });
      await expect(link).toBeVisible();
      await link.click();
      await adminPage.waitForURL(`**/admin/conversations?code=${CODE}`, { timeout: 5_000 });
    });

  test('revoke code → card leaves the active list, shows revoked under that filter',
    async ({ adminPage }) => {
      await openCodes(adminPage);
      await openCard(adminPage, CODE);
      await adminPage.getByTestId(`code-revoke-${CODE}`).click();
      // Turning a code off cannot be undone, so it asks first.
      await adminPage.getByTestId('code-revoke-confirm-confirm').click();
      await expect(adminPage.getByTestId('codes-filter-revoked')).toContainText('1', { timeout: 5_000 });
      await adminPage.getByTestId('codes-filter-revoked').click();
      // The chip is named "turned off"; the row says so in its state word.
      const row = adminPage.getByTestId(`code-row-${CODE}`);
      await expect(row).toContainText(/turned off/i, { timeout: 5_000 });
      await expect(row).toHaveAttribute('data-state', 'off');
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

async function openCodes(page: Page): Promise<void> {
  await gotoAdminSection(page, 'codes');
  await page.waitForURL('**/admin/codes', { timeout: 5_000 });
}

// openCard —— each code is a row; its code is the toggle that opens the full card beneath it.
async function openCard(page: Page, code: string): Promise<Locator> {
  const toggle = page.getByTestId(`code-row-${code}`).getByRole('button', { name: code, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  return page.getByTestId(`code-card-${code}`);
}

// createCode —— open the "new code" modal, fill code + label, submit. Leaves the
// modal state as-is (open on failure, closed on success) for the caller to assert.
async function createCode(page: Page, code: string, label: string): Promise<void> {
  await page.getByRole('button', { name: /new code/i }).click();
  await expect(page.getByTestId('code-form')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('code-input').fill(code);
  await page.getByTestId('code-label').fill(label);
  await page.getByTestId('code-create').click();
}
