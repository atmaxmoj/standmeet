// voice-codeless-phone.spec.ts —— a visitor with no code opens the home page on a phone and speaks
// (owner 2026-12-24, on the live site: "这语音不行，怎么录不进啊").
//
// A codeless visitor's session opens with their first question, and the transcribe route needs a
// session. So a first question that was SPOKEN was recorded, uploaded and refused with a 401, every
// time. voice-input.spec.ts did not see it: it enters with a code, which opens the session at once.
//
// Same page, same report: while it records the mic is a stop square, and the own-key offer is small
// words at the bottom right, not a line of its own above the input.

import { test, expect } from '@/fixtures/test';
import type { Locator, Playwright } from '@playwright/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { updateRole } from '@/fixtures/admin-mutations';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { openHome } from '@/fixtures/navigate';
import { createProvider } from '@/fixtures/providers';
import { getRoleByName } from '@/fixtures/roles';
import { fakeMicArgs } from '@/fixtures/voice';

const OWNER = {
  email: 'voice-codeless@example.com', password: 'correct-horse-battery-staple',
  handle: 'voicecodeless', fullName: 'Voice Codeless Owner',
};

test.use({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  launchOptions: { args: fakeMicArgs('voice-en.wav') },
});

test.describe('voice · a codeless visitor on a phone', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => { await initOpenOwner(playwright); });

  test('the first question can be spoken', async ({ page }) => {
    test.setTimeout(120_000);
    await page.context().grantPermissions(['microphone']);
    await openHome(page);
    const mic = page.getByTestId('chat-mic');
    await mic.tap({ timeout: 20_000 });
    await expect(page.getByTestId('visitor-question').last(), 'the spoken words were asked')
      .toContainText(/quick brown fox/i, { timeout: 60_000 });
    await expect(page.getByTestId('answer-body').last(), 'and answered').not.toBeEmpty({ timeout: 30_000 });
  });

  test('while it records the mic is a stop square, and pressing it stops', async ({ page }) => {
    await page.context().grantPermissions(['microphone']);
    await openHome(page);
    const mic = page.getByTestId('chat-mic');
    await expect(mic).toBeVisible({ timeout: 20_000 });
    await expect(mic.getByTestId('chat-mic-stop'), 'at rest: a microphone').toHaveCount(0);
    await mic.tap();
    await expect(mic.getByTestId('chat-mic-stop'), 'recording: a stop square').toBeVisible();
    await mic.tap();
    await expect(mic, 'the press ended the recording').not.toHaveAttribute('data-state', 'recording');
    await expect(mic.getByTestId('chat-mic-stop'), 'the square goes with it').toHaveCount(0);
  });

  test('the own-key offer is small words under the input, at the right', async ({ page }) => {
    await openHome(page);
    const offer = page.getByTestId('agent-widget-byok-offer');
    await expect(offer).toHaveText(/^use your ai$/i, { timeout: 20_000 });
    const [o, send] = [await boxOf(offer), await boxOf(page.getByRole('button', { name: /^ask/i }))];
    expect(o.y, 'under the input').toBeGreaterThanOrEqual(send.y + send.height - 1);
    expect(o.y - (send.y + send.height), 'right under it, no line of its own').toBeLessThanOrEqual(8);
    expect(Math.abs((o.x + o.width) - (send.x + send.width)), 'at the right end').toBeLessThanOrEqual(16);
    expect(o.height, 'still a 44px target').toBeGreaterThanOrEqual(44);
    await offer.tap();
    await expect(page.getByTestId('agent-widget-byok'), 'it opens the key panel').toBeVisible();
  });
});

async function boxOf(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

// An owner whose AI answers people with no code: the public role has a provider with quota.
async function initOpenOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const provider = await createProvider(request, csrf, {
    label: 'public-free', provider: 'deepseek', endpoint: 'http://llm-gateway:9300', model: 'model-public', key: 'sk-public',
  });
  const role = await getRoleByName(request, 'public');
  await updateRole(request, csrf, role.id, { name: role.name, provider_id: provider.id });
  await request.dispose();
}
