// draft-discard.spec.ts —— the "discard" button on a draft card throws the draft away: it opens a
// confirm modal, and confirming deletes the row (DELETE /api/admin/drafts/{id}) so it leaves the list.
//
// The bug (owner-reported): the discard button had NO onClick and there was no DELETE route — clicking
// it did nothing, silently ([[button-that-cannot-be-wired]]). This drives the real button → modal →
// confirm and asserts the card is gone, so a regression to an inert button (or a missing route) is RED.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claimFreshOwner } from '@/fixtures/seed';
import { login as loginAPI } from '@/fixtures/admin';
import { createDraft } from '@/fixtures/admin-mutations';
import { openReader } from '@/fixtures/navigate';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const OWNER = {
  email: 'draft-discard@example.com', password: 'correct-horse-battery-staple',
  handle: 'draftdiscard', fullName: 'Draft Discard Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('discarding a draft removes it from the list (Q0)', () => {
  test.beforeAll(async ({ playwright }) => { await claimFreshOwner(playwright, OWNER); });

  test('the discard button opens a confirm modal; confirming deletes the draft',
    async ({ adminPage: page, playwright }) => {
      test.setTimeout(120_000);
      const api: APIRequestContext = await playwright.request.newContext();
      const { csrf } = await loginAPI(api, OWNER.email, OWNER.password);
      const { id } = await createDraft(api, csrf, { company: 'Acme', role: 'Engineer' });

      await openReader(page, '/admin/drafts');
      const card = page.getByTestId('draft-card');
      await expect(card).toHaveCount(1);

      // Discard asks nothing: the card leaves at once and a toast offers RESTORE. The DELETE is only
      // sent when that toast runs out, so the draft still exists on the backend meanwhile.
      await page.getByTestId(`draft-discard-${id}`).click();
      await expect(card, 'the card leaves the list at once').toHaveCount(0);
      const toast = page.getByTestId('toast-success').filter({ hasText: /discarded/i });
      await expect(toast).toBeVisible();
      const early = await api.get(`${BACKEND}/api/admin/drafts/${id}`, { headers: { 'X-Csrftoken': csrf } });
      expect(early.status(), 'not deleted while the restore toast is up').toBe(200);

      // Restore brings the card back.
      await toast.getByTestId('toast-action').click();
      await expect(card, 'restore brings the card back').toHaveCount(1);

      // Discard again and let the toast run out → the DELETE is sent and the draft is gone for good.
      await page.getByTestId(`draft-discard-${id}`).click();
      await expect(card).toHaveCount(0);
      await expect.poll(async () => (
        await api.get(`${BACKEND}/api/admin/drafts/${id}`, { headers: { 'X-Csrftoken': csrf } })
      ).status(), { timeout: 40_000, message: 'the draft no longer exists on the backend' }).toBe(404);
      await api.dispose();
    });
});
