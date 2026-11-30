// supplier-add-modal.spec.ts —— the "+ add" modal on /admin/suppliers:
// the 18-entry SUPPLIER_REGISTRY filtered by 5 category tabs + a dynamic config form.
//
// Business story: the owner wants to connect Notion / Calendar / S3 or any new supplier →
// clicks "+ add supplier" → picks a category tab → clicks a catalog card → fields[] renders
// the form automatically → connect. GCal booking follows this exact path — appending an
// entry to the registry, and the UI picks it up automatically.

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin /suppliers · add modal + dynamic config form', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  // The modal has no category tabs (nor storage entries) any more: it lists the built-in services as
  // tiles; picking one closes the modal and opens that card's connect form on the page, whose
  // fields render from the service's own declaration.
  test('"+ add a service" → modal lists the services → pick one → its derived form opens',
    async ({ adminPage }) => {
      await openSuppliers(adminPage);
      await adminPage.getByTestId('supplier-add-open').click();
      await expect(adminPage.getByTestId('supplier-card-smtp')).toBeVisible();
      await expect(adminPage.getByTestId('supplier-card-google-calendar')).toBeVisible();
      await adminPage.getByTestId('supplier-card-smtp').click();
      // The modal closes
      await expect(adminPage.getByTestId('supplier-modal-close')).toHaveCount(0);
      // The picked card's form is open: fields render dynamically (host / port / username / password …)
      const card = adminPage.getByTestId('supplier-row-smtp');
      await expect(card.getByTestId('supplier-field-host')).toBeVisible({ timeout: 5_000 });
      await card.getByTestId('supplier-field-host').fill('smtp.example.com');
      await expect(card.getByTestId('supplier-field-host')).toHaveValue('smtp.example.com');
      await expect(card.getByTestId('supplier-field-password')).toHaveAttribute('type', 'password');
    });

  test('"not in the list?" → assemble view is OpenAPI-only (CalDAV is a block, connected from its card)',
    async ({ adminPage }) => {
      await openSuppliers(adminPage);
      await adminPage.getByTestId('supplier-add-open').click();
      // The assemble view is the bring-your-own-OpenAPI path, behind one disclosure at the foot of
      // the modal (there is no per-seam "calendar" tile any more). CalDAV is no longer a protocol
      // form assembled here — it is a shipped block, connected from its own catalog card (below),
      // so the assemble view does not hand-roll a CalDAV credentials form.
      await adminPage.getByText(/not in the list\?/i).click();
      const modal = adminPage.getByRole('dialog');
      await expect(modal.getByTestId('supplier-spec-input')).toBeVisible();
      // Scoped to the modal: the CalDAV card on the page behind it owns a supplier-field-url.
      await expect(modal.getByTestId('supplier-field-url'), 'no built-in CalDAV form here')
        .toHaveCount(0);
    });

  test('CalDAV block is a catalog card whose derived form asks for url/username/password',
    async ({ adminPage }) => {
      await openSuppliers(adminPage);
      // The shipped CalDAV block is a connectable catalog card (like google-calendar). Its form is
      // derived by the backend from the block's declared config, so the fields render here without
      // the frontend naming caldav.
      const card = adminPage.getByTestId('supplier-row-caldav');
      await expect(card).toBeVisible();
      // Named by its provider title, not the seam — so it's distinct from the Google calendar card
      // (both fill the "calendar" seam; both reading "calendar" would be indistinguishable).
      await expect(card.getByTestId('supplier-card-name')).toHaveText('Calendar on your own server (CalDAV)');
      // Every card starts closed: its form sits behind the card's "connect" toggle.
      await card.getByTestId('supplier-connect-toggle').click();
      await expect(card.getByTestId('supplier-field-url')).toBeVisible();
      await expect(card.getByTestId('supplier-field-username')).toBeVisible();
      await expect(card.getByTestId('supplier-field-password'))
        .toHaveAttribute('type', 'password');
    });

  test('Telegram block is a catalog card whose derived form asks for a token',
    async ({ adminPage }) => {
      await openSuppliers(adminPage);
      // Telegram (kind=credential) is also connected from its catalog card, not the add-modal —
      // its derived form is a single masked token field.
      const card = adminPage.getByTestId('supplier-row-telegram');
      await expect(card).toBeVisible();
      await expect(card.getByTestId('supplier-field-token'))
        .toHaveAttribute('type', 'password');
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await loginAPI(request, OWNER.email, OWNER.password);
  await request.dispose();
}

async function openSuppliers(page: Page): Promise<void> {
  await gotoAdminSection(page, 'suppliers');
  await page.waitForURL('**/admin/suppliers');
}
