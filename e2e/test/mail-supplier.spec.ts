// mail-supplier.spec.ts —— the access-code email loop, end to end, real SMTP.
//
// User story: owner configures + verifies the mail supplier (Mailpit) → a visitor
// submits an access request → owner approves → the access-code email lands in the
// visitor's inbox via Mailpit, carrying the right code + a /<page>?code= link → the
// visitor can genuinely open a session with that code. A real service (Mailpit), no
// mock.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Playwright } from '@playwright/test';

import { claim, login } from '@/fixtures/admin';
import { approveAccessRequest } from '@/fixtures/admin-mutations';
import { configureMailSupplier, clearMailpit, waitForMailTo } from '@/fixtures/mail';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { issueSession } from '@/fixtures/visitor';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const OWNER = {
  email: 'mailloop@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'mailloop',
  fullName: 'Mail Loop Owner',
};
const RECRUITER = 'recruiter@corp.test';

test.describe('mail supplier access-code loop', () => {
  test.beforeAll(async ({ playwright }) => {
    await setup(playwright);
  });

  test('approve a request → code emailed → code opens a session',
    async ({ playwright }) => {
      const request = await playwright.request.newContext();
      const requestID = await seedRequestID(request);
      await clearMailpit(request); // drop the configure-time test email to owner
      const { code, link } = await approve(request, requestID);

      const body = await waitForMailTo(request, RECRUITER);
      expect(body).toContain(code);
      expect(body).toContain(link);

      // closed loop: the recruiter's emailed code actually opens a session.
      const sess = await issueSession(request, {
        handle: OWNER.handle, mode: 'code', code, visitor_name: 'Recruiter',
      });
      expect(sess.session_token).toBeTruthy();
      await request.dispose();
    });

  test('approve rejects (404) an unknown request id',
    async ({ playwright }) => {
      const request = await playwright.request.newContext();
      const { csrf } = await login(request, OWNER.email, OWNER.password);
      const missing = '00000000-0000-0000-0000-000000000000';
      // eslint-disable-next-line e2e-local/no-direct-mutating-api -- action under test: approve of unknown request id rejected with 404
      const res = await request.post(`${BACKEND}/api/admin/access-requests/${missing}/approve`, {
        headers: { 'X-Csrftoken': csrf }, data: {},
      });
      expect(res.status()).toBe(404);
      await request.dispose();
    });

  // Runs last: disconnect removes the supplier, so can_deliver_codes flips back
  // to false and the gate hides its request-access block again.
  test('disconnect → can_deliver_codes false → gate hides request-access',
    async ({ playwright, page }) => {
      const request = await playwright.request.newContext();
      const { csrf } = await login(request, OWNER.email, OWNER.password);
      // eslint-disable-next-line e2e-local/no-direct-mutating-api -- action under test: disconnect flips can_deliver_codes; needs helper: suppliers
      const dis = await request.post(`${BACKEND}/api/admin/suppliers/smtp/disconnect`, {
        headers: { 'X-Csrftoken': csrf }, data: {},
      });
      expect(dis.status()).toBe(200);
      const inst = await request.get(`${BACKEND}/api/v1/instance`);
      expect((await inst.json() as { can_deliver_codes: boolean }).can_deliver_codes).toBe(false);
      await request.dispose();
      await page.getByRole('link', { name: /ask for one/i }).click();
      await page.waitForURL('**/gate', { timeout: 10_000 });
      // The gate itself rendered (the code door is there), and offers no way to ask for a code.
      await expect(page.getByTestId('gate-code')).toBeVisible();
      await expect(page.getByRole('button', { name: /ask for a code/i })).toHaveCount(0);
    });
});

async function setup(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await configureMailSupplier(request, OWNER.email, OWNER.password);
  await request.dispose();
}

async function seedRequestID(request: APIRequestContext): Promise<string> {
  await request.post(`${BACKEND}/api/v1/access-requests`, {
    data: {
      name: 'Recruiter', org: 'Corp', email: RECRUITER,
      message: 'I would like access to talk about a backend role.',
    },
  });
  await login(request, OWNER.email, OWNER.password);
  const res = await request.get(`${BACKEND}/api/admin/access-requests`);
  const { items } = await res.json() as { items: { id: string; email: string }[] };
  const hit = items.find((r) => r.email === RECRUITER);
  if (!hit) throw new Error('seeded access request not found in admin list');
  return hit.id;
}

async function approve(
  request: APIRequestContext, id: string,
): Promise<{ code: string; link: string }> {
  const { csrf } = await login(request, OWNER.email, OWNER.password);
  const res = await approveAccessRequest(request, csrf, id);
  return await res.json() as { code: string; link: string };
}
