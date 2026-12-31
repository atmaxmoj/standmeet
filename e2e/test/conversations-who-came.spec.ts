// conversations-who-came.spec.ts —— BLACK BOX. The owner looked at the conversations list and could
// not tell who had come: each row said a name and a code, and nothing about where the visitor sat
// (owner, 2026-12-31: "这个我想看ip，我想知道是谁来了"). The address was in the API and not on the
// page; an address alone does not say "a person at home" or "a data centre" either.
//
// Contract: a row of the conversations list shows the visitor's address, the country it is in and
// the organisation that runs its network (from the bundled db-ip databases). A row with no known
// address shows none of the three.
//
// The input is Google's public resolver, a stable, well-known network.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const APP = process.env['BASE_URL'] ?? 'http://localhost:38127';

const OWNER = {
  email: 'whocame@example.com', password: 'correct-horse-battery-staple',
  handle: 'whocame', fullName: 'Who Came Owner',
};
const CODE = 'WHOCAME-1';
const KNOWN = { visitor: 'From Google', ip: '8.8.8.8' };
const UNKNOWN = { visitor: 'From Nowhere' };

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

// comeIn —— a visitor enters with the code through the app hop, as a browser does.
async function comeIn(request: APIRequestContext, visitor: string, headers: Record<string, string>): Promise<void> {
  const res = await request.post(`${APP}/api/v1/sessions`, {
    headers, data: { handle: OWNER.handle, mode: 'code', code: CODE, visitor_name: visitor },
  });
  expect(res.status(), `${visitor} enters with the code`).toBe(200);
}

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(600_000);
  resetInstance();
  const owner = await playwright.request.newContext();
  await claim(owner, findSetupToken(), {
    email: OWNER.email, password: OWNER.password, handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(owner, OWNER.email, OWNER.password);
  await createCode(owner, csrf, { code: CODE, label: 'whocame' });
  await owner.dispose();
  const visitor = await playwright.request.newContext();
  await comeIn(visitor, KNOWN.visitor, { 'X-Forwarded-For': KNOWN.ip });
  await comeIn(visitor, UNKNOWN.visitor, {});
  await visitor.dispose();
});

test('a row says where the visitor came from: address, country, network owner', async ({ adminPage }) => {
  await gotoAdminSection(adminPage, 'conversations');
  const row = adminPage.getByTestId('conv-table').getByRole('listitem').filter({ hasText: KNOWN.visitor });
  await expect(row, 'a row for the visitor').toHaveCount(1, { timeout: 20_000 });
  const from = row.getByTestId('conv-from');
  await expect(from, 'the address').toContainText(KNOWN.ip);
  await expect(from, 'the country').toContainText('US');
  await expect(from, 'the network owner by name').toContainText(/google/i);
});

test('a row with no known address shows no origin line', async ({ adminPage }) => {
  await gotoAdminSection(adminPage, 'conversations');
  const row = adminPage.getByTestId('conv-table').getByRole('listitem').filter({ hasText: UNKNOWN.visitor });
  await expect(row, 'a row for the visitor').toHaveCount(1, { timeout: 20_000 });
  await expect(row.getByTestId('conv-from')).toHaveCount(0);
});
