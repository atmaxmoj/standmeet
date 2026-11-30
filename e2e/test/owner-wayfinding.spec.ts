// owner-wayfinding.spec.ts —— a pointer the admin gives the owner leads to the thing it names.
//
// User story (a newcomer who skipped the AI step during setup, 2026-11-24 walkthrough):
//   1. the dashboard says "no usable AI provider" and offers a way there. Following it must land
//      on a page where the key can be typed. It used to lead to api · mcp, which holds MCP keys
//      and has no AI key field at all.
//   2. the MCP setup panel gives a config snippet to paste into Claude Desktop. The host in that
//      snippet must be THIS instance's address. It used to be the constant https://standmeet.local,
//      so a snippet copied as given could never connect.

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim, clearAIProviderKey } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'wayfinding@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'wayfinding',
  fullName: 'Way Finding',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('owner wayfinding: a pointer leads to the thing it names', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('"no usable AI provider" → its link lands where the key can be typed',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'dashboard');
      await adminPage.reload();
      await expect(adminPage.getByTestId('needs-hand')).toContainText(/ai provider/i, { timeout: 10_000 });
      await adminPage.getByTestId('dashboard-jump-ai').click();
      await expect(
        adminPage.getByTestId('ai-provider-key'),
        'the page the dashboard sends the owner to must hold the AI key field',
      ).toBeVisible({ timeout: 10_000 });
    });

  test('MCP setup snippet names this instance, not a placeholder host',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'api-mcp');
      const panel = adminPage.getByTestId('mcp-install-panel');
      await expect(panel).toBeVisible({ timeout: 10_000 });
      const origin = new URL(adminPage.url()).origin;
      await expect(panel, 'the snippet must carry the address the owner is looking at').toContainText(origin);
      await expect(panel).not.toContainText('standmeet.local');
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await clearAIProviderKey(request, { email: OWNER.email, password: OWNER.password });
  await request.dispose();
}
