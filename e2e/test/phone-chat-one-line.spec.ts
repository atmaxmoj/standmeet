// phone-chat-one-line.spec.ts —— on a phone the conversation gets the screen: the header is one
// line, and the input is one row with speak and send at its right end (owner 2026-12-24: the mobile
// header is too tall, keep it to one line; the input is broken into two lines, the controls belong
// at the right, like Gemini's input).
//
// The criteria are geometric: a text assertion reads the same whether the bar is one row or four.
// What no longer fits on the line has to stay reachable, so the menu is driven too.
//
// RED before the fix: the room's strip was four rows (~200px), a reader's bar plus strip was four
// rows, and the mic and ASK sat on a second line under the field.

import { test, expect } from '@/fixtures/test';
import type { Locator, Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { publishEntry, seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { enterCodeSession, openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'phone-line@example.com', password: 'correct-horse-battery-staple',
  handle: 'phoneowner', fullName: 'Phone Owner',
};
const CODE = 'PHONE-LINE-2026';
// One 44px touch row plus the bar's own padding and rule.
const ONE_LINE = 56;

// A real phone: narrow, touch, coarse pointer (the 44px targets are what made the rows tall).
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.describe('phone chat · one-line header, one-row input', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => { await initOwner(playwright); });

  for (const width of [390, 320]) {
    test(`the room's header is one line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await enterCodeSession(page, CODE);
      const strip = await boxOf(page.getByTestId('session-strip'));
      expect(strip.height, 'the header is one line').toBeLessThanOrEqual(ONE_LINE);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, 'nothing runs past the screen').toBeLessThanOrEqual(width);
      await expect(page.getByTestId('session-strip-turns-used'), 'the question count stays on the line').toBeInViewport();
    });
  }

  test('what left the line is in the menu, and works from there', async ({ page }) => {
    await enterCodeSession(page, CODE);
    await openMenu(page);
    await expect(page.getByTestId('locale-opt-zh'), 'the language list waits for its own button').toBeHidden();
    await expect(page.getByTestId('phone-session-status'), 'the code in use').toContainText(CODE);
    await expect(page.getByTestId('session-strip-exit'), 'leave').toBeInViewport();
    await expect(page.getByTestId('wiki-theme-toggle'), 'dark mode').toBeInViewport();
    await expect(page.getByTestId('locale-switch'), 'language').toBeInViewport();
    await page.getByRole('link', { name: 'notes', exact: true }).tap();
    await page.waitForURL('**/wiki**');
  });

  test('a reader page with a session has one line above the text too', async ({ page }) => {
    await enterCodeSession(page, CODE);
    await openReader(page, '/wiki');
    const body = await boxOf(page.getByTestId('wiki-scroll'));
    expect(body.y, 'the text starts right under one line').toBeLessThanOrEqual(ONE_LINE);
    await openMenu(page);
    await expect(page.getByTestId('phone-session-status').filter({ visible: true })).toContainText(CODE);
    await page.getByRole('link', { name: 'essays', exact: true }).tap();
    await page.waitForURL('**/writings**');
  });

  test('the input is one row: the field, then speak, then send at the right', async ({ page }) => {
    await enterCodeSession(page, CODE);
    const { field, mic, send } = await controls(page);
    expect(Math.abs(middle(field) - middle(mic)), 'speak is level with the field (px)').toBeLessThanOrEqual(2);
    expect(Math.abs(middle(field) - middle(send)), 'send is level with the field (px)').toBeLessThanOrEqual(2);
    expect(mic.x, 'speak is right of the field').toBeGreaterThanOrEqual(field.x + field.width);
    expect(send.x, 'send is right of speak').toBeGreaterThanOrEqual(mic.x + mic.width);
    expect(field.width, 'the field keeps most of the row').toBeGreaterThan(390 / 2);
    for (const [name, b] of [['speak', mic], ['send', send]] as const) {
      expect(Math.min(b.width, b.height), `${name} is a 44px target`).toBeGreaterThanOrEqual(44);
    }
  });

  test('a long question grows the field; speak and send stay at the right of its last line', async ({ page }) => {
    await enterCodeSession(page, CODE);
    const one = (await controls(page)).field.height;
    await page.getByTestId('chat-input-field').fill('a question long enough to need several lines '.repeat(4));
    const { field, mic, send } = await controls(page);
    expect(field.height, 'the field grew').toBeGreaterThan(one * 1.5);
    expect(mic.x, 'speak still right of the field').toBeGreaterThanOrEqual(field.x + field.width);
    for (const b of [mic, send]) {
      expect(Math.abs((b.y + b.height) - (field.y + field.height)), 'level with the last line').toBeLessThanOrEqual(4);
    }
    await page.getByTestId('chat-input').getByRole('button', { name: /^ask/i }).tap();
    await expect(page.getByTestId('visitor-question').last(), 'send asks').toContainText('several lines');
  });
});

// Found in this spec's screenshots: the reason came back by itself once the box emptied on send.
test.describe('phone chat · the empty-ASK reason', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => { await initOwner(playwright); });

  test('it goes for good once a question is asked', async ({ page }) => {
    await enterCodeSession(page, CODE);
    const send = page.getByTestId('chat-input').getByRole('button', { name: /^ask/i });
    await send.tap();
    await expect(page.getByTestId('chat-empty-hint'), 'an empty press says why').toBeVisible();
    await page.getByTestId('chat-input-field').fill('a real question');
    await send.tap();
    await expect(page.getByTestId('answer-body').last(), 'answered').toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('chat-empty-hint'), 'the old reason stays gone').toHaveCount(0);
  });
});

type Box = { x: number; y: number; width: number; height: number };

const middle = (b: Box): number => b.y + b.height / 2;

async function boxOf(l: Locator): Promise<Box> {
  await expect(l).toBeVisible({ timeout: 20_000 });
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

async function controls(page: Page): Promise<{ field: Box; mic: Box; send: Box }> {
  const form = page.getByTestId('chat-input');
  return {
    mic: await boxOf(form.getByTestId('chat-mic')),
    field: await boxOf(form.getByTestId('chat-input-field')),
    send: await boxOf(form.getByRole('button', { name: /^ask/i })),
  };
}

async function openMenu(page: Page): Promise<void> {
  await page.getByTestId('phone-menu').filter({ visible: true }).tap();
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'phone-line');
  const sid = await initMCP(request, token);
  const { wikiID } = await seedPublicWiki(request, token, sid, { body: 'A note to read.', title: 'A Note' });
  await publishEntry(request, token, sid, { genre: 'wiki', id: wikiID, excerpt: 'a note.' });
  await createCode(request, csrf, { code: CODE, label: 'phone', max_turns_per_session: 50 });
  await request.dispose();
}
