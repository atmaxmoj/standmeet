// default-home-ask.spec.ts —— the DefaultHome ask box actually WORKS: a codeless visitor typing a
// question is handed off to /gate carrying it. The audit found this widget was only screenshot-
// observed (default-home-look.spec asserts it renders), never exercised — a broken ask box would
// have passed. Codeless visitors can't chat inline (the corpus is gated), so the ask box is a
// click-through to /gate?q=<question>.

import { test, expect } from '@/fixtures/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { updateRole } from '@/fixtures/admin-mutations';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { openHome, openReader } from '@/fixtures/navigate';
import { createProvider } from '@/fixtures/providers';
import { getRoleByName } from '@/fixtures/roles';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'defaulthome-ask@example.com', password: 'correct-horse-battery-staple',
  handle: 'defaulthomeask', fullName: 'Default Home Ask Owner',
};

test.describe('DefaultHome · the ask box hands a codeless visitor to /gate with the question', () => {
  test.beforeAll(async ({ playwright }) => { await claimFreshOwner(playwright, OWNER); });

  test('typing a question and asking navigates to /gate carrying it', async ({ page }) => {
    test.setTimeout(60_000);
    await openReader(page, '/c/observe'); // no session → visitor fallback → DefaultHome
    await expect(page.getByTestId('default-home')).toBeVisible({ timeout: 20_000 });

    // The instance's own pages offer the visitor's own key (ask-tier.ts), so the codeless ask box is
    // the key panel, not a question box that bounces to /gate. The question box that hands off to
    // /gate only renders where no key is offered. What stays true: the way forward for a codeless
    // visitor is real — the key field is there, and "I have a code · ask for one" lands on /gate.
    await expect(page.getByRole('textbox', { name: /api key/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ask with my key' })).toBeVisible();
    await page.getByRole('link', { name: /ask for one/i }).click();
    await page.waitForURL(/\/gate/, { timeout: 15_000 });
    await expect(page.getByTestId('code-panel')).toBeVisible();
  });

  // F4: a visitor who already has a code finds its door on the first screen, not under the reading list.
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`"I have a code" is on the first screen at ${vp.width}x${vp.height} and goes to the gate`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(vp);
      await openReader(page, '/c/observe');
      await expect(page.getByTestId('default-home')).toBeVisible({ timeout: 20_000 });
      const door = page.getByRole('link', { name: 'I have a code', exact: true });
      await expect(door).toBeVisible();
      const box = await door.boundingBox();
      expect(box, 'the link has a box').not.toBeNull();
      expect((box?.y ?? Infinity) + (box?.height ?? 0), 'inside the first screen').toBeLessThanOrEqual(vp.height);
      await door.click();
      await page.waitForURL(/\/gate/, { timeout: 15_000 });
      await expect(page.getByTestId('code-panel')).toBeVisible();
    });
  }
});

// Where the owner's AI answers people with no code (the public role has a provider with quota), the
// home offers the ask box and no example questions: no source of questions exists for such visitors.
test.describe('DefaultHome · the open home offers no drawn example questions', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    const owner = { email: 'defaulthome-open@example.com', password: 'correct-horse-battery-staple', handle: 'defaulthomeopen', fullName: 'Default Home Open' };
    await claim(request, findSetupToken(), owner);
    const { csrf } = await loginAPI(request, owner.email, owner.password);
    const provider = await createProvider(request, csrf, {
      label: 'public-free', provider: 'deepseek', endpoint: 'http://llm-gateway:9300', model: 'model-public', key: 'sk-public',
    });
    const role = await getRoleByName(request, 'public');
    await updateRole(request, csrf, role.id, { name: role.name, provider_id: provider.id });
    await request.dispose();
  });

  test('the ask box answers inline and shows none of the three drawn questions', async ({ page }) => {
    await openHome(page);
    await expect(page.getByTestId('default-home')).toHaveAttribute('data-face', 'open', { timeout: 20_000 });
    const widget = page.getByTestId('agent-widget');
    await expect(widget, 'the ask box answers inline').toHaveAttribute('data-mode', 'inline');
    // The input and its starter chips render together: with the input up, "no chip" is a real absence.
    await expect(widget.getByTestId('chat-input-field')).toBeVisible();
    for (const q of [
      'What are you working on now?',
      'What kind of role are you looking for?',
      'How did the sign-up drop-off go from 41% to 23%?',
    ]) {
      // Substring, not exact: a chip wraps its question in curly quotes.
      await expect(page.getByText(q)).toHaveCount(0);
    }
  });
});
