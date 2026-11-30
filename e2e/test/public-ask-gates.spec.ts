// public-ask-gates.spec.ts — a purely public visitor with no code and no BYOAI
// **cannot chat directly**. The product model has only three tiers: has a code /
// BYOAI (brings their own key) / gate (blocked outright). A public visitor asking in
// the homepage Ask box should **route to /gate** (fill in a code or BYOAI), not open
// a chat directly using the owner's key.
//
// Currently (the bug): homepage public mode → issuePublicSession() sends a session
// and opens chat directly → **RED**.
// After the fix: an ask in public mode routes to /gate → GREEN.

import { test, expect } from '@/fixtures/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'gateowner@example.com', password: 'correct-horse-battery-staple',
  handle: 'gateowner', fullName: 'Gate Owner',
};

test.describe('no-code/no-BYOAI visitor cannot chat ungated', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
    });
    await request.dispose();
  });

  test('asking on the public index routes to /gate, no chat happens',
    async ({ page }) => {
      await openReader(page, '/');
      // `/` on an unedited instance is DefaultHome. This instance has no public model, so a
      // codeless visitor is not offered a question box on the owner's key: only the visitor's own-key
      // form, and the way to the gate.
      const ownKey = page.getByRole('button', { name: 'ask with my key' });
      await expect(ownKey).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="agent-widget-input"]'),
        'no codeless question box on the owner\'s key').toHaveCount(0);
      // The way in for someone with a code is the gate, not a chat.
      await page.getByRole('link', { name: /I have a code · ask for one/ }).click();
      await expect(page).toHaveURL(/\/gate/, { timeout: 5_000 });
      await expect(page.getByTestId('code-panel')).toBeVisible();
      // No answer was produced (no chat happened by bypassing the gate).
      await expect(page.locator('[data-testid="answer-body"]')).toHaveCount(0);
    });
});
